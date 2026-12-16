#!/usr/bin/env python3
"""
Fusiona una versión nueva del Excel/Google Sheet del CRM con la base de datos (esquema v2).

Reglas:
  * El Excel es la fuente más actualizada para los datos de cada interés, pero una celda vacía
    nunca borra un dato que ya existe en el CRM.
  * Los intereses que el equipo ya actualizó dentro del CRM (por correo, captura o edición)
    conservan los datos que cambiaron ahí; el Excel solo completa los vacíos.
  * La etapa nunca retrocede, salvo que el avance en el CRM haya venido solo de una sugerencia
    de la IA (sin comunicación nueva): en ese caso manda el Excel.
  * Notices, gestiones y tareas registrados solo en el CRM se conservan.
  * La pestaña "Concretados" marca inversiones aterrizadas: si ya eran un interés, se marca como
    aterrizado; si no, se crea con origen "aterrizaje" (reportada directamente).

Uso:
  python3 -I scripts/fusionar_excel.py data-privada/v2/excel.json data-privada/respaldos PREFIJO > fusion.sql
"""
import collections
import difflib
import json
import os
import re
import sys
import uuid

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from importar_hoja import ACTORES_EXTRA, CORREOS_CONOCIDOS, RE_NUM, canal_y_dir, es_rme, fecha, money, q, region_de  # noqa: E402

excel = json.load(open(sys.argv[1]))
carpeta, prefijo = sys.argv[2], sys.argv[3]
L = lambda t: json.load(open(os.path.join(carpeta, f"{prefijo}-{t}.json")))[0]["coalesce"]  # noqa: E731

ints, nots, nis = L("interests"), L("notices"), L("notice_interests")
ges, tasks, hist, actors, team = L("gestiones"), L("tasks"), L("stage_history"), L("actors"), L("team_members")
ADS = next(m["id"] for m in team if m["iniciales"] == "ADS")

ETAPA_VIEJA_A_NUEVA = {"recibido": "identificado", "deteccion": "identificado", "diagnostico": "evaluacion",
                       "vinculacion": "acompanamiento", "facilitacion": "acompanamiento", "decision": "decision",
                       "concretado": "aterrizado", "postinversion": "aterrizado"}
ETAPA_EXCEL = {"1. Detección": "identificado", "2. Diagnóstico": "evaluacion", "3. Vinculación": "acompanamiento",
               "4. Facilitación": "acompanamiento", "5. En espera": "decision", "6. Concretado": "aterrizado"}
ORDEN = ["identificado", "evaluacion", "acompanamiento", "decision", "aterrizado"]
PRIORIDAD = {"Máxima": "maxima", "Alta": "alta", "Media": "media", "Baja": "baja"}
PIPE = {"✔ Aprobado": "aprobado", "✘ Rechazado": "rechazado", "No registrado": "no_registrado"}
# Nombres que faltan en el Excel (tomados del notice correspondiente)
NOMBRES_FALTANTES = {"CRI-00882.26": "CREV LATAM"}
BIMESTRE_MES = {"ene": 1, "mar": 3, "may": 5, "jul": 7, "sep": 9, "nov": 11}

norm = lambda s: re.sub(r"[\s‑–]", "", (s or "").upper())  # noqa: E731
drive_id = lambda u: (re.search(r"/d/([\w-]{20,})", u or "") or re.search(r"[?&]id=([\w-]{20,})", u or "") or [None, None])[1]  # noqa: E731
folder_id = lambda u: (re.search(r"/folders/([\w-]{20,})", u or "") or [None, None])[1]  # noqa: E731

out = ["-- Fusión del Excel generada por scripts/fusionar_excel.py", "begin;",
       f"select set_config('crm.member', {q(ADS)}, true);",
       "select set_config('crm.motivo', 'Actualización desde el Excel del 16-12-2026', true);"]
reporte = collections.defaultdict(list)

# ---------------------------------------------------------------- actores
actor_id = {a["nombre"]: a["id"] for a in actors}


def asegurar_actor(nombre):
    nombre = (nombre or "").strip()
    if not nombre:
        return None
    if nombre in actor_id:
        return actor_id[nombre]
    aid = str(uuid.uuid4())
    actor_id[nombre] = aid
    if es_rme(nombre):
        tipo = "consulado" if nombre.startswith("Consulmex") else "oficina" if nombre.startswith("Oficina") else "embajada"
        pais, region = region_de(nombre)
        if tipo == "consulado" and pais in ("Estados Unidos", "Canadá"):
            region = "america_norte"
        out.append(f"insert into actors (id, nombre, tipo, pais, region, correo) values ({q(aid)}, {q(nombre)}, {q(tipo)}, {q(pais)}, {q(region)}, {q(CORREOS_CONOCIDOS.get(nombre))}) on conflict (nombre) do nothing;")
    else:
        tipo, largo = ACTORES_EXTRA.get(nombre, ("gobierno_estatal" if nombre.upper().startswith("SEDECO") else "otro", None))
        out.append(f"insert into actors (id, nombre, tipo, siglas) values ({q(aid)}, {q(nombre)}, {q(tipo)}, {q(largo)}) on conflict (nombre) do nothing;")
    reporte["actores_nuevos"].append(nombre)
    return aid


# ---------------------------------------------------------------- intereses
by_ref = {i["ref_inicial"].strip(): i for i in ints}
editados_en_crm = {i["id"] for i in ints if i.get("updated_by")}
avance_solo_ia = {h["interest_id"] for h in hist if (h.get("motivo") or "").startswith("Análisis IA")}
id_por_ref = {r: i["id"] for r, i in by_ref.items()}


def vacio(v):
    return v is None or v == "" or v == [] or v == "{}"


for fila in excel["intereses"]:
    r, lk = fila["v"], fila["links"]
    ref = r["NOTICE INICIAL (ID)"].strip()
    nombre = r["NOMBRE INVERSIONISTA"].strip() or NOMBRES_FALTANTES.get(ref, "")
    datos = {
        "nombre": nombre or None,
        "fecha_inicio": fecha(r["FECHA"]),
        "rme_id": asegurar_actor(r["RME"]),
        "pais": r["PAÍS"].strip() or None,
        "sector": r["SECTOR"].strip() or None,
        "tipo_inversionista": r["TIPO INVERSIONISTA"].strip() or None,
        "tipos_inversion": [t.strip() for t in r["TIPO INVERSIÓN"].split(",") if t.strip()],
        "monto_usd": money(r["MONTO ESTIMADO (USD)"]),
        "prioridad_manual": PRIORIDAD.get(r["PRIORIDAD"].strip()),
        "plan_mexico": r["ALINEADO PLAN MÉXICO"].strip().upper() == "TRUE",
        "pipe_registro": PIPE.get(r["REGISTRO PDE"].strip()),
        "pipeable": r["PIPEABLE"].strip() or None,
        "descripcion_corta": r["DESCRIPCIÓN ESTRATÉGICA"].strip() or None,
        "descripcion": r["DESCRIPCIÓN LARGA"].strip() or None,
        "necesidades": r["NECESIDADES / REQUERIMIENTOS"].strip() or None,
        "ficha_url": lk.get("FICHA DE INVERSIÓN"),
        "carpeta_url": lk.get("ENLACE CARPETA"),
        "notas_internas": r["ACCIONES PENDIENTES OTROS"].strip() or None,
    }
    etapa_x = r["ETAPA DEL PROCESO"].strip()
    descartado = etapa_x == "Descartado"
    etapa_nueva = ETAPA_EXCEL.get(etapa_x)

    actual = by_ref.get(ref)
    if not actual:
        if not nombre and not any(x["v"]["NOTICE INICIAL (ID)"].strip() == ref for x in excel["notices"]):
            reporte["omitidos"].append(ref)
            continue
        iid = str(uuid.uuid4())
        id_por_ref[ref] = iid
        campos = {k: v for k, v in datos.items() if not vacio(v)}
        campos.setdefault("nombre", nombre or ref)
        campos["etapa"] = etapa_nueva or "identificado"
        if descartado:
            campos["estatus"] = "descartado"
            campos["motivo_cierre"] = "Marcado como descartado en el Excel"
        campos.update({"id": iid, "ref_inicial": ref, "responsable_id": ADS})
        cols = ", ".join(campos)
        vals = ", ".join(q(v) + ("::etapa" if k == "etapa" else "::estatus_interes" if k == "estatus" else "::prioridad" if k == "prioridad_manual" else "")
                         for k, v in campos.items())
        out.append(f"insert into interests ({cols}) values ({vals});")
        reporte["intereses_nuevos"].append(f"{ref} · {campos['nombre']}")
        continue

    iid = actual["id"]
    cambios = {}
    for k, v in datos.items():
        if vacio(v):
            continue
        previo = actual.get(k)
        if iid in editados_en_crm and not vacio(previo):
            iguales = str(previo) == str(v) or (isinstance(v, (int, float)) and previo is not None and abs(float(previo) - float(v)) < 1)
            if not iguales and k in ("monto_usd", "etapa", "necesidades", "estados_destino", "empleos"):
                reporte["conservados_del_crm"].append(f"{actual['nombre']}: {k} = {previo} (Excel dice {v})")
            continue
        if k == "monto_usd" and previo is not None and abs(float(previo) - float(v)) < 1:
            continue
        if str(previo if previo is not None else "") != str(v):
            cambios[k] = v
    # etapa
    etapa_crm = ETAPA_VIEJA_A_NUEVA.get(actual["etapa"], actual["etapa"])
    if etapa_nueva and etapa_nueva != etapa_crm:
        if ORDEN.index(etapa_nueva) > ORDEN.index(etapa_crm) or iid in avance_solo_ia:
            cambios["etapa"] = etapa_nueva
            reporte["etapas"].append(f"{actual['nombre']}: {etapa_crm} → {etapa_nueva}")
        else:
            reporte["etapas_conservadas"].append(f"{actual['nombre']}: se queda en {etapa_crm} (Excel: {etapa_x})")
    if descartado and actual["estatus"] != "descartado":
        cambios["estatus"] = "descartado"
        cambios["motivo_cierre"] = "Marcado como descartado en el Excel"
        reporte["etapas"].append(f"{actual['nombre']}: descartado")
    if cambios:
        sets = ", ".join(f"{k} = {q(v)}" + ("::etapa" if k == "etapa" else "::estatus_interes" if k == "estatus" else "::prioridad" if k == "prioridad_manual" else "")
                         for k, v in cambios.items())
        out.append(f"update interests set {sets} where id = {q(iid)};")
        reporte["intereses_actualizados"].append(f"{actual['nombre']}: {', '.join(cambios)}")

# ---------------------------------------------------------------- tareas (acciones sugeridas)
tareas_imp = collections.defaultdict(list)
for t in tasks:
    if t["origen"] == "importada" and t["estatus"] == "pendiente":
        tareas_imp[t["interest_id"]].append(t)
miembro = {m["iniciales"]: m["id"] for m in team}
for fila in excel["intereses"]:
    r = fila["v"]
    iid = id_por_ref.get(r["NOTICE INICIAL (ID)"].strip())
    if not iid:
        continue
    acc = r["ACCIONES SUGERIDAS"].strip()
    m = re.match(r"^([A-Z]{2,5})\s*:\s*(.*)$", acc, re.S)
    resp, texto = (m.group(1), m.group(2).strip()) if m else (None, acc)
    previas = tareas_imp.get(iid, [])
    if any(p["titulo"].strip() == texto[:500].strip() for p in previas):
        continue
    for p in previas:
        out.append(f"update tasks set estatus = 'hecha', completed_at = now(), detalle = coalesce(detalle, 'Cerrada al actualizar desde el Excel (la acción sugerida cambió)') where id = {q(p['id'])};")
        reporte["tareas_cerradas"].append(p["titulo"][:70])
    if texto:
        out.append(f"insert into tasks (interest_id, titulo, responsable_id, origen) values ({q(iid)}, {q(texto[:500])}, {q(miembro.get(resp))}, 'importada');")
        reporte["tareas_nuevas"].append(texto[:70])

# ---------------------------------------------------------------- notices
nid = {n["id"]: n for n in nots}
numeros_por_interes = collections.defaultdict(set)
notice_por_clave = {}
for r in nis:
    n = nid[r["notice_id"]]
    numeros_por_interes[r["interest_id"]].add(norm(n["numero"]))
for n in nots:
    notice_por_clave.setdefault((norm(n["numero"]), n.get("fecha") or ""), n)

nuevos_notices = []
for fila in excel["notices"]:
    r, lk = fila["v"], fila["links"]
    numero, ref = r["NÚMERO NOTICE"].strip(), r["NOTICE INICIAL (ID)"].strip()
    iid = id_por_ref.get(ref)
    if not numero or not iid:
        continue
    f = fecha(r["FECHA"])
    url = r.get("HIPERVÍNCULO", "").strip() if r.get("HIPERVÍNCULO", "").startswith("http") else lk.get("HIPERVÍNCULO")
    existente = notice_por_clave.get((norm(numero), f or ""))
    if norm(numero) in numeros_por_interes[iid]:
        # ya ligado: completar enlace y resumen si cambió (solo notices importados)
        n = existente or next((x for x in nots if norm(x["numero"]) == norm(numero)), None)
        if n:
            sets = []
            if url and not n.get("drive_url"):
                sets.append(f"drive_url = {q(url)}")
            if n["origen"] == "importacion" and r["DESCRIPCIÓN / NOVEDADES"].strip() and r["DESCRIPCIÓN / NOVEDADES"].strip() != (n.get("resumen") or "").strip():
                sets.append(f"resumen = {q(r['DESCRIPCIÓN / NOVEDADES'].strip())}")
            if sets:
                out.append(f"update notices set {', '.join(sets)} where id = {q(n['id'])};")
                reporte["notices_actualizados"].append(numero)
        continue
    if existente:
        out.append(f"insert into notice_interests (notice_id, interest_id) values ({q(existente['id'])}, {q(iid)}) on conflict do nothing;")
        numeros_por_interes[iid].add(norm(numero))
        reporte["notices_ligados"].append(f"{numero} → {ref}")
        continue
    nuevo = str(uuid.uuid4())
    canal, direccion = canal_y_dir(numero, r["REMITENTE"], r["DESTINATARIO"])
    out.append(
        "insert into notices (id, numero, fecha, canal, direccion, remitente, destinatarios, resumen, drive_url, origen) values ("
        + ", ".join([q(nuevo), q(numero), q(f), q(canal) + "::canal_notice", q(direccion) + "::direccion_notice",
                     q(r["REMITENTE"].strip() or None), q(r["DESTINATARIO"].strip() or None),
                     q(r["DESCRIPCIÓN / NOVEDADES"].strip() or None), q(url), q("importacion")]) + ");")
    out.append(f"insert into notice_interests (notice_id, interest_id) values ({q(nuevo)}, {q(iid)});")
    notice_por_clave[(norm(numero), f or "")] = {"id": nuevo, "numero": numero, "fecha": f, "origen": "importacion"}
    numeros_por_interes[iid].add(norm(numero))
    nuevos_notices.append({"id": nuevo, "iid": iid, "r": r, "fecha": f, "direccion": direccion})
    reporte["notices_nuevos"].append(f"{numero} ({f}) → {ref}")

# gestiones derivadas de los ECO nuevos a actores que no son RME
ges_existentes = {(g["interest_id"], g["actor"], g.get("fecha_envio")) for g in ges}
for n in nuevos_notices:
    r = n["r"]
    if n["direccion"] != "saliente":
        continue
    for dest in [d.strip() for d in r["DESTINATARIO"].split(",") if d.strip()]:
        if es_rme(dest) or dest == "JDE" or (n["iid"], dest, n["fecha"]) in ges_existentes:
            continue
        out.append(
            "insert into gestiones (interest_id, actor, actor_id, descripcion, notice_salida_id, fecha_envio, estatus) values ("
            + ", ".join([q(n["iid"]), q(dest), q(asegurar_actor(dest)), q(r["DESCRIPCIÓN / NOVEDADES"].strip() or None),
                         q(n["id"]), q(n["fecha"]), "'enviada'"]) + ");")
        reporte["gestiones_nuevas"].append(f"{dest} ({n['fecha']})")
# gestiones respondidas: si llegó un notice nuevo del actor después del envío
for n in nuevos_notices:
    if n["direccion"] != "entrante" or not n["fecha"]:
        continue
    rem = n["r"]["REMITENTE"].strip().split()[0] if n["r"]["REMITENTE"].strip() else ""
    if not rem or es_rme(n["r"]["REMITENTE"]):
        continue
    out.append(
        f"update gestiones set estatus = 'respondida', fecha_respuesta = {q(n['fecha'])}, notice_respuesta_id = {q(n['id'])} "
        f"where interest_id = {q(n['iid'])} and estatus = 'enviada' and actor ilike {q(rem + '%')} and fecha_envio <= {q(n['fecha'])};")

# ---------------------------------------------------------------- concretados (inversiones aterrizadas)
todos = [(ref, iid) for ref, iid in id_por_ref.items()]
nombre_de = {i["id"]: i["nombre"] for i in ints}
for fila in excel["intereses"]:
    if fila["v"]["NOTICE INICIAL (ID)"].strip() in id_por_ref:
        nombre_de.setdefault(id_por_ref[fila["v"]["NOTICE INICIAL (ID)"].strip()], fila["v"]["NOMBRE INVERSIONISTA"])
ref_de_notice = collections.defaultdict(set)
for fila in excel["notices"]:
    ref_de_notice[norm(fila["v"]["NÚMERO NOTICE"])].add(fila["v"]["NOTICE INICIAL (ID)"].strip())
limpio = lambda s: re.sub(r"\b(co|ltd|inc|s\.?a\.?|de|r\.?l\.?|c\.?v\.?|group|private|limited|corporation|mexico|méxico|the|industries)\b|[^a-z0-9 ]", " ", (s or "").lower()).split()  # noqa: E731
parecido = lambda a, b: difflib.SequenceMatcher(None, " ".join(limpio(a)), " ".join(limpio(b))).ratio()  # noqa: E731


def fecha_bimestre(b):
    b = (b or "").strip().lower()[:3]
    mes = BIMESTRE_MES.get(b)
    return f"2026-{mes:02d}-01" if mes else None


for fila in excel["concretados"]:
    r, lk = fila["v"], fila["links"]
    ref, nombre = r["NOTICE INICIAL (ID)"].strip(), r["NOMBRE INVERSIONISTA"].strip()
    monto = money(r["MONTO ESTIMADO (USD)"])
    fa = fecha_bimestre(r["BIMESTRE"])
    destino, como = None, ""
    if ref in id_por_ref:
        destino, como = id_por_ref[ref], "misma referencia"
    else:
        base = ref.split(" - ")[0].strip()
        for rr in ref_de_notice.get(norm(base), set()):
            if rr in id_por_ref and parecido(nombre, nombre_de.get(id_por_ref[rr], "")) > 0.45:
                destino, como = id_por_ref[rr], f"notice {base}"
        if not destino:
            mejor = max(todos, key=lambda x: parecido(nombre, nombre_de.get(x[1], "")))
            if parecido(nombre, nombre_de.get(mejor[1], "")) > 0.8:
                destino, como = mejor[1], "nombre"
    carta = lk.get("CARTA DE ALTO IMPACTO")
    if destino:
        out.append(f"update interests set etapa = 'aterrizado'::etapa, estatus = 'activo'::estatus_interes, monto_aterrizado_usd = {q(monto)}, fecha_aterrizaje = coalesce(fecha_aterrizaje, {q(fa)}) where id = {q(destino)};")
        reporte["aterrizadas_de_interes"].append(f"{nombre} → {nombre_de.get(destino)} ({como})")
    else:
        destino = str(uuid.uuid4())
        id_por_ref[ref] = destino
        campos = {"id": destino, "ref_inicial": ref, "nombre": nombre, "fecha_inicio": fa, "rme_id": asegurar_actor(r["RME"]),
                  "pais": r["PAÍS"].strip() or None, "sector": r["SECTOR"].strip() or None, "monto_usd": monto,
                  "monto_aterrizado_usd": monto, "fecha_aterrizaje": fa, "origen_registro": "aterrizaje", "responsable_id": ADS,
                  "descripcion_corta": "Inversión reportada como concretada (sin interés de inversión previo registrado)."}
        campos = {k: v for k, v in campos.items() if v is not None}
        out.append(f"insert into interests ({', '.join(campos)}, etapa) values ({', '.join(q(v) for v in campos.values())}, 'aterrizado'::etapa) on conflict (ref_inicial) do nothing;")
        base = ref.split(" - ")[0].strip()
        out.append(f"insert into notice_interests (notice_id, interest_id) select id, {q(destino)} from notices where upper(replace(numero,' ','')) = {q(norm(base))} on conflict do nothing;")
        reporte["aterrizadas_directas"].append(f"{ref} · {nombre}")
    if carta and drive_id(carta):
        out.append(f"insert into documentos (interest_id, categoria, nombre, drive_id, drive_url) values ({q(destino)}, 'carta', 'Carta de alto impacto', {q(drive_id(carta))}, {q(carta)}) on conflict do nothing;")

# ---------------------------------------------------------------- documentos de Drive (fichas y notices)
out.append("""
insert into documentos (interest_id, categoria, nombre, drive_id, drive_url)
select i.id, 'ficha', 'Ficha de inversión', substring(i.ficha_url from '/d/([\\w-]{20,})'), i.ficha_url
from interests i where i.ficha_url ~ '/d/[\\w-]{20,}'
on conflict do nothing;

insert into documentos (interest_id, notice_id, categoria, nombre, drive_id, drive_url)
select ni.interest_id, n.id, 'notice', n.numero, substring(n.drive_url from '/d/([\\w-]{20,})'), n.drive_url
from notices n join notice_interests ni on ni.notice_id = n.id
where n.drive_url ~ '/d/[\\w-]{20,}'
on conflict do nothing;
""")

out.append("commit;")
print("\n".join(out))
with open(os.path.join(os.path.dirname(sys.argv[1]), "reporte_fusion.json"), "w") as f:
    json.dump(reporte, f, ensure_ascii=False, indent=1)
print("-- " + json.dumps({k: len(v) for k, v in reporte.items()}, ensure_ascii=False), file=sys.stderr)

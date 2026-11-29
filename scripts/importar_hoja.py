#!/usr/bin/env python3
"""
Convierte la exportación del Google Sheet "Intereses de inversión CRM" en un
archivo SQL listo para cargarse en la base de datos del CRM.

Entradas (carpeta data-privada/, que NUNCA se sube al repositorio):
  main.json          pestaña "Intereses de inversión"  (formato Sheets API values)
  notices.json       pestaña "Notices"
  links.json         hipervínculos de ficha y carpeta por interés
  eco_examples.json  ECO reales usados como ejemplos de estilo
  equipo.json        (opcional) equipo y correos autorizados

Salida:
  data-privada/carga_inicial.sql

Uso:
  python3 -I scripts/importar_hoja.py data-privada
"""
import collections
import datetime as dt
import json
import os
import re
import sys
import uuid

BASE = sys.argv[1] if len(sys.argv) > 1 else "data-privada"
HOY = dt.date.today()


def load(name, default=None):
    p = os.path.join(BASE, name)
    if not os.path.exists(p):
        return default
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def q(v):
    """Literal SQL seguro."""
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return str(v)
    if isinstance(v, list):
        return "array[" + ",".join(q(x) for x in v) + "]::text[]" if v else "'{}'::text[]"
    s = str(v).replace("'", "''")
    return f"'{s}'"


def fecha(s):
    s = (s or "").strip()
    m = re.match(r"^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$", s)
    if not m:
        return None
    d, mth, y = map(int, m.groups())
    try:
        return dt.date(y, mth, d).isoformat()
    except ValueError:
        return None


def money(s):
    s = (s or "").replace("$", "").replace(",", "").strip()
    try:
        v = float(s)
        return v if v > 0 else None
    except ValueError:
        return None


# --------------------------------------------------------------------------
# Catálogos de apoyo
# --------------------------------------------------------------------------
REGION_PAIS = {
    "america_norte": ["Estados Unidos", "EUA", "Canadá"],
    "europa": ["Alemania", "Austria", "Bélgica", "Dinamarca", "España", "Finlandia", "Francia", "Irlanda", "Italia",
               "Noruega", "Países Bajos", "Polonia", "Reino Unido", "República Checa", "Suecia", "Suiza", "Turquía",
               "Azerbaiyán", "Eslovenia"],
    "asia_pacifico": ["Australia", "China", "Corea", "Filipinas", "India", "Indonesia", "Japón", "Malasia",
                      "Nueva Zelandia", "Singapur", "Taiwán", "Vietnam", "Hong Kong"],
    "africa_medio_oriente": ["Egipto", "Israel", "Jordania", "Kuwait", "Nigeria"],
    "america_latina": ["Brasil", "Chile", "Colombia", "Costa Rica", "El Salvador", "Guatemala", "Panamá", "Perú",
                       "Trinidad y Tobago"],
}
CIUDAD_PAIS = {
    "Atlanta": "Estados Unidos", "Brownsville": "Estados Unidos", "Calgary": "Canadá", "Chicago": "Estados Unidos",
    "Denver": "Estados Unidos", "Detroit": "Estados Unidos", "Eagle Pass": "Estados Unidos", "El Paso": "Estados Unidos",
    "Houston": "Estados Unidos", "Indianápolis": "Estados Unidos", "Laredo": "Estados Unidos",
    "Los Angeles": "Estados Unidos", "McAllen": "Estados Unidos", "Miami": "Estados Unidos",
    "Nueva York": "Estados Unidos", "Presidio": "Estados Unidos", "Sacramento": "Estados Unidos",
    "San Antonio": "Estados Unidos", "San Diego": "Estados Unidos", "San Francisco": "Estados Unidos",
    "Santa Ana": "Estados Unidos", "Tucson": "Estados Unidos", "Leamington": "Canadá", "Montreal": "Canadá",
    "Toronto": "Canadá", "Vancouver": "Canadá", "Barcelona": "España", "Estambul": "Turquía",
    "Frankfurt": "Alemania", "Milán": "Italia", "Guangzhou": "China", "Hong Kong": "China", "Shanghai": "China",
    "Mumbai": "India", "Rio de Janeiro": "Brasil", "Sao Paulo": "Brasil",
}
CORREOS_CONOCIDOS = {
    "Consulmex Houston": "conhouston@sre.gob.mx", "Consulmex Denver": "condenver@sre.gob.mx",
    "Consulmex Milán": "conmilan@sre.gob.mx", "Consulmex Mumbai": "conmumbai@sre.gob.mx",
    "Embamex Italia": "embitalia@sre.gob.mx", "Embamex India": "embindia@sre.gob.mx",
    "Embamex Vietnam": "embvietnam@sre.gob.mx", "Embamex Dinamarca": "embdinamarca@sre.gob.mx",
    "Embamex Turquía": "embturquia@sre.gob.mx", "Embamex Perú": "embperu@sre.gob.mx",
    "Embamex Polonia": "embpolonia@sre.gob.mx", "Embamex Kuwait": "embkuwait@sre.gob.mx",
    "DGCP": "dgepolitico@sre.gob.mx", "JUCI": "juci@sre.gob.mx", "SSAN": "ssan@sre.gob.mx",
    "Agenda Canciller": "agendacanciller@sre.gob.mx", "SPART": "sparticular@sre.gob.mx",
}
ACTORES_EXTRA = {
    # nombre: (tipo, siglas/nombre largo)
    "JDE": ("interno_sre", "Jefatura de Unidad de Diplomacia Económica"),
    "DGCP": ("interno_sre", "Dirección General de Coordinación Política"),
    "JUCI": ("interno_sre", "Jefatura de Unidad de Coordinación Intersectorial"),
    "SSAN": ("interno_sre", "Subsecretaría para América del Norte"),
    "SPART": ("interno_sre", "Secretaría Particular"),
    "Agenda Canciller": ("interno_sre", "Agenda del Canciller"),
    "SE": ("dependencia_federal", "Secretaría de Economía"),
    "SETECN SE": ("dependencia_federal", "Secretaría Técnica de la Oficina del C. Secretario (SE)"),
    "SSCE SE": ("dependencia_federal", "Subsecretaría de Comercio Exterior (SE)"),
    "UIEG SE": ("dependencia_federal", "Unidad de Inteligencia Económica Global (SE)"),
    "SENER": ("dependencia_federal", "Secretaría de Energía"),
    "SEMARNAT": ("dependencia_federal", "Secretaría de Medio Ambiente y Recursos Naturales"),
    "SHCP": ("dependencia_federal", "Secretaría de Hacienda y Crédito Público"),
    "SICT": ("dependencia_federal", "Secretaría de Infraestructura, Comunicaciones y Transportes"),
    "SEMAR": ("dependencia_federal", "Secretaría de Marina"),
    "ATDT": ("dependencia_federal", "Agencia de Transformación Digital y Telecomunicaciones"),
    "Secretaría de Salud": ("dependencia_federal", "Secretaría de Salud"),
    "Pemex": ("dependencia_federal", "Petróleos Mexicanos"),
    "AMSDE": ("camara_asociacion", "Asociación Mexicana de Secretarías de Desarrollo Económico"),
    "AMPIP": ("camara_asociacion", "Asociación Mexicana de Parques Industriales Privados"),
    "AMIA": ("camara_asociacion", "Asociación Mexicana de la Industria Automotriz"),
    "AMID": ("camara_asociacion", "Asociación Mexicana de Industrias Innovadoras de Dispositivos Médicos"),
    "AME": ("camara_asociacion", "Asociación Mexicana de Energía"),
    "CAMIMEX": ("camara_asociacion", "Cámara Minera de México"),
    "CANACINTRA Nacional": ("camara_asociacion", "Cámara Nacional de la Industria de Transformación"),
    "CANAINCA": ("camara_asociacion", "Cámara Nacional de la Industria Cafetalera"),
    "CANAIVE": ("camara_asociacion", "Cámara Nacional de la Industria del Vestido"),
    "CANAINTEX": ("camara_asociacion", "Cámara Nacional de la Industria Textil"),
    "CANIETI": ("camara_asociacion", "Cámara Nacional de la Industria Electrónica, de Telecomunicaciones y TI"),
    "CANIFARMA": ("camara_asociacion", "Cámara Nacional de la Industria Farmacéutica"),
    "CMIC": ("camara_asociacion", "Cámara Mexicana de la Industria de la Construcción"),
    "CNA": ("camara_asociacion", "Consejo Nacional Agropecuario"),
    "COMENER": ("camara_asociacion", "Consejo Mexicano de la Energía"),
    "Consejo INDEX": ("camara_asociacion", "Consejo Nacional de la Industria Maquiladora y Manufacturera de Exportación"),
    "Clúster Dispositivos Médicos BC.": ("camara_asociacion", "Clúster de Dispositivos Médicos de Baja California"),
    "CEDITE Jalisco": ("camara_asociacion", "CEDITE Jalisco"),
    "SEDECO Guanajuato": ("gobierno_estatal", None), "SEDECO Morelos": ("gobierno_estatal", None),
    "SEDECO Hidalgo": ("gobierno_estatal", None), "SEDECO NL": ("gobierno_estatal", "SEDECO Nuevo León"),
    "SEDECO Tamaulipas": ("gobierno_estatal", None),
}
ETAPAS = {
    "1. Detección": "deteccion", "2. Diagnóstico": "diagnostico", "3. Vinculación": "vinculacion",
    "4. Facilitación": "facilitacion", "5. En espera": "decision", "6. Concretado": "concretado",
}
PRIORIDAD = {"Máxima": "maxima", "Alta": "alta", "Media": "media", "Baja": "baja"}
PIPE = {"✔ Aprobado": "aprobado", "✘ Rechazado": "rechazado", "No registrado": "no_registrado"}

RE_NUM = re.compile(r"^\s*([A-Za-z]{2,6})[-‑ ]?(\d{2,6})")


def region_de(nombre_rme):
    pais = None
    if nombre_rme.startswith("Consulmex "):
        pais = CIUDAD_PAIS.get(nombre_rme[len("Consulmex "):])
    elif nombre_rme.startswith("Embamex "):
        pais = nombre_rme[len("Embamex "):]
        pais = {"EUA": "Estados Unidos", "Bélgica-UE": "Bélgica"}.get(pais, pais)
    elif nombre_rme.startswith("Oficina "):
        pais = nombre_rme[len("Oficina "):]
    for reg, paises in REGION_PAIS.items():
        if pais and any(pais.startswith(p) for p in paises):
            return pais, reg
    return pais, None


def canal_y_dir(numero, remitente, destinatario):
    n = (numero or "").strip().lower()
    if "wa" in n.split() or n.startswith("mensaje"):
        canal = "whatsapp"
    elif n.startswith("videollamada"):
        canal = "videollamada"
    elif n.startswith("correo"):
        canal = "correo"
    elif n.startswith("comentario"):
        canal = "nota"
    elif n.startswith("llamada"):
        canal = "llamada"
    else:
        canal = "oficio"
    rem = (remitente or "").strip()
    if rem == "JDE":
        direccion = "saliente"
    elif "JDE" in (destinatario or ""):
        direccion = "entrante"
    elif canal == "nota":
        direccion = "interno"
    else:
        direccion = "entrante"
    return canal, direccion


def es_rme(nombre):
    return nombre.startswith(("Consulmex", "Embamex", "Oficina "))


def main():
    main_v = load("main.json")["values"]
    head = main_v[0]
    rows = [dict(zip(head, r + [""] * (len(head) - len(r)))) for r in main_v[1:] if any(c.strip() for c in r[:3])]
    notices_v = load("notices.json")["values"]
    nrows = [r + [""] * (8 - len(r)) for r in notices_v[1:] if any(c.strip() for c in r)]
    links = load("links.json", {})
    examples = load("eco_examples.json", [])
    equipo = load("equipo.json", None)

    out = ["-- Carga inicial generada por scripts/importar_hoja.py el " + HOY.isoformat(), "begin;"]

    # ---------------- Equipo ----------------
    if equipo is None:
        equipo = [
            {"nombre": "Andrés Daniels", "iniciales": "ADS", "cargo": "Director de Atracción de Inversiones", "rol": "admin", "correos": []},
            {"nombre": "Kevin Betancourt", "iniciales": "KBC", "cargo": "Subdirector de Atracción de Inversiones", "rol": "editor", "correos": []},
            {"nombre": "JOEA (por confirmar)", "iniciales": "JOEA", "cargo": None, "rol": "editor", "correos": []},
        ]
    miembros = {}
    for m in equipo:
        mid = str(uuid.uuid4())
        miembros[m["iniciales"]] = mid
        out.append(
            f"insert into team_members (id, nombre, iniciales, cargo, rol) values ({q(mid)}, {q(m['nombre'])}, {q(m['iniciales'])}, {q(m.get('cargo'))}, {q(m['rol'])}::rol_usuario);")
        for c in m.get("correos", []):
            out.append(f"insert into allowed_emails (email, member_id) values ({q(c.lower().strip())}, {q(mid)});")

    # ---------------- Actores ----------------
    actores = {}
    nombres_rme = set(r["RME"] for r in rows if r["RME"])
    for r in nrows:
        for campo in (r[4], r[5]):
            for x in campo.split(","):
                x = x.strip()
                if x:
                    nombres_rme.add(x) if es_rme(x) else None
    # prefijos de referencia: de los notices entrantes de cada RME
    pref_count = collections.defaultdict(collections.Counter)
    for r in nrows:
        m = RE_NUM.match(r[0])
        if m and es_rme(r[4]) and not r[0].upper().startswith("ECO"):
            pref_count[r[4]][m.group(1).upper()] += 1
    for nombre in sorted(nombres_rme):
        aid = str(uuid.uuid4())
        actores[nombre] = aid
        tipo = "consulado" if nombre.startswith("Consulmex") else "oficina" if nombre.startswith("Oficina") else "embajada"
        pais, region = region_de(nombre)
        if tipo == "consulado" and pais in ("Estados Unidos", "Canadá"):
            region = "america_norte"
        pref = pref_count[nombre].most_common(1)[0][0] if pref_count[nombre] else None
        out.append(
            f"insert into actors (id, nombre, tipo, prefijo_ref, pais, region, correo) values ({q(aid)}, {q(nombre)}, {q(tipo)}, {q(pref)}, {q(pais)}, {q(region)}, {q(CORREOS_CONOCIDOS.get(nombre))});")
    for nombre, (tipo, largo) in ACTORES_EXTRA.items():
        aid = str(uuid.uuid4())
        actores[nombre] = aid
        out.append(
            f"insert into actors (id, nombre, tipo, siglas, correo) values ({q(aid)}, {q(nombre)}, {q(tipo)}, {q(largo)}, {q(CORREOS_CONOCIDOS.get(nombre))});")

    # ---------------- Intereses ----------------
    interes_id = {}
    salientes_por_interes = collections.Counter()
    for r in nrows:
        if r[4].strip() == "JDE":
            salientes_por_interes[r[1].strip()] += 1

    tareas = []
    for r in rows:
        ref = r["NOTICE INICIAL (ID)"].strip()
        if ref in interes_id:
            print(f"Aviso: fila duplicada omitida para {ref!r} (inversionista: {r['NOMBRE INVERSIONISTA']!r})")
            continue
        iid = str(uuid.uuid4())
        interes_id[ref] = iid
        etapa_hoja = r["ETAPA DEL PROCESO"].strip()
        estatus = "activo"
        motivo = None
        if etapa_hoja == "Descartado":
            estatus, etapa, motivo = "descartado", "deteccion", "Marcado como descartado en la hoja original"
        else:
            etapa = ETAPAS.get(etapa_hoja)
            if etapa in (None, "deteccion") and salientes_por_interes[ref] == 0:
                etapa = "recibido"       # nadie le ha respondido aún
            elif etapa is None:
                etapa = "deteccion"
        tipos = [t.strip() for t in r["TIPO INVERSIÓN"].split(",") if t.strip()]
        sector = r["SECTOR"].strip() or None
        lk = links.get(ref, {})
        notas = r["ACCIONES PENDIENTES OTROS"].strip() or None
        out.append(
            "insert into interests (id, ref_inicial, nombre, fecha_inicio, rme_id, pais, sector, tipo_inversionista, tipos_inversion, etapa, estatus, motivo_cierre, monto_usd, prioridad_manual, plan_mexico, pipe_registro, pipeable, descripcion_corta, descripcion, necesidades, ficha_url, carpeta_url, responsable_id, notas_internas) values ("
            + ", ".join([
                q(iid), q(ref), q(r["NOMBRE INVERSIONISTA"].strip() or ref), q(fecha(r["FECHA"])),
                q(actores.get(r["RME"].strip())), q(r["PAÍS"].strip() or None), q(sector),
                q(r["TIPO INVERSIONISTA"].strip() or None), q(tipos), q(etapa) + "::etapa", q(estatus) + "::estatus_interes",
                q(motivo), q(money(r["MONTO ESTIMADO (USD)"])),
                (q(PRIORIDAD[r["PRIORIDAD"].strip()]) + "::prioridad") if r["PRIORIDAD"].strip() in PRIORIDAD else "null",
                q(r["ALINEADO PLAN MÉXICO"].strip().upper() == "TRUE"), q(PIPE.get(r["REGISTRO PDE"].strip(), "no_registrado")),
                q(r["PIPEABLE"].strip() or None), q(r["DESCRIPCIÓN ESTRATÉGICA"].strip() or None),
                q(r["DESCRIPCIÓN LARGA"].strip() or None), q(r["NECESIDADES / REQUERIMIENTOS"].strip() or None),
                q(lk.get("ficha")), q(lk.get("carpeta")), q(miembros.get("ADS")), q(notas),
            ]) + ");")
        acc = r["ACCIONES SUGERIDAS"].strip()
        if acc:
            m = re.match(r"^([A-Z]{2,5})\s*:\s*(.*)$", acc, re.S)
            resp, texto = (m.group(1), m.group(2)) if m else (None, acc)
            tareas.append((iid, texto.strip(), miembros.get(resp)))

    # ---------------- Notices ----------------
    # Un mismo número estándar (ECO/2940/2026, ISR0537…) en la misma fecha es un solo notice ligado a varios intereses.
    grupos = collections.OrderedDict()
    for r in nrows:
        numero = r[0].strip()
        ref_ini = r[1].strip()
        if not numero or ref_ini not in interes_id:
            continue
        estandar = bool(RE_NUM.match(numero)) or numero.upper().startswith("ECO")
        clave = (numero.upper(), fecha(r[2]) or "") if estandar else (numero.upper(), fecha(r[2]) or "", ref_ini)
        g = grupos.setdefault(clave, {"row": r, "intereses": [], "urls": []})
        g["intereses"].append(interes_id[ref_ini])
        if r[7].startswith("http"):
            g["urls"].append(r[7])

    notice_info = []   # para derivar gestiones
    for clave, g in grupos.items():
        r = g["row"]
        nid = str(uuid.uuid4())
        canal, direccion = canal_y_dir(r[0], r[4], r[5])
        out.append(
            "insert into notices (id, numero, fecha, canal, direccion, remitente, destinatarios, resumen, drive_url, origen) values ("
            + ", ".join([q(nid), q(r[0].strip()), q(fecha(r[2])), q(canal) + "::canal_notice", q(direccion) + "::direccion_notice",
                         q(r[4].strip() or None), q(r[5].strip() or None), q(r[6].strip() or None),
                         q(g["urls"][0] if g["urls"] else None), q("importacion")]) + ");")
        for iid in dict.fromkeys(g["intereses"]):
            out.append(f"insert into notice_interests (notice_id, interest_id) values ({q(nid)}, {q(iid)});")
        notice_info.append({"id": nid, "row": r, "intereses": list(dict.fromkeys(g["intereses"])),
                            "fecha": fecha(r[2]), "direccion": direccion})

    # ---------------- Gestiones (derivadas de ECO a actores que no son RME) ----------------
    n_gest = 0
    for ni in notice_info:
        r = ni["row"]
        if ni["direccion"] != "saliente":
            continue
        destinos = [d.strip() for d in r[5].split(",") if d.strip()]
        for dest in destinos:
            if es_rme(dest) or dest == "JDE":
                continue
            for iid in ni["intereses"]:
                # ¿hubo después un notice entrante de ese actor para el mismo interés?
                resp = None
                for nj in notice_info:
                    if iid in nj["intereses"] and nj["direccion"] == "entrante" and nj["fecha"] and ni["fecha"] \
                            and nj["fecha"] >= ni["fecha"] and dest.split()[0] in (nj["row"][4] or ""):
                        resp = nj
                        break
                estatus = "respondida" if resp else "enviada"
                out.append(
                    "insert into gestiones (interest_id, actor, actor_id, descripcion, notice_salida_id, notice_respuesta_id, fecha_envio, fecha_respuesta, estatus) values ("
                    + ", ".join([q(iid), q(dest), q(actores.get(dest)), q(r[6].strip() or None), q(ni["id"]),
                                 q(resp["id"] if resp else None), q(ni["fecha"]), q(resp["fecha"] if resp else None),
                                 q(estatus) + "::estatus_gestion"]) + ");")
                n_gest += 1

    # ---------------- Tareas importadas ----------------
    for iid, texto, resp in tareas:
        out.append(
            f"insert into tasks (interest_id, titulo, responsable_id, origen) values ({q(iid)}, {q(texto[:500])}, {q(resp)}, 'importada');")

    # ---------------- Ejemplos de estilo ----------------
    for e in examples:
        out.append(
            f"insert into eco_examples (tipo, numero, asunto, texto) values ({q(e['tipo'])}, {q(e['numero'])}, {q(e['asunto'])}, {q(e['texto'])});")

    out.append("commit;")
    path = os.path.join(BASE, "carga_inicial.sql")
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(out) + "\n")
    print(f"Intereses: {len(rows)} | Notices: {len(grupos)} (de {len(nrows)} filas) | Gestiones: {n_gest} | "
          f"Tareas: {len(tareas)} | Actores: {len(actores)} | Ejemplos ECO: {len(examples)}")
    print(f"SQL escrito en {path}")


if __name__ == "__main__":
    main()

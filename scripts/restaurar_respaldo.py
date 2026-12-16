#!/usr/bin/env python3
"""Genera SQL para restaurar un respaldo (JSON por tabla) en una base vacía con el esquema correspondiente."""
import glob, json, os, sys
carpeta, prefijo = sys.argv[1], sys.argv[2]
orden = ["team_members", "allowed_emails", "actors", "cc_rules", "catalog_values", "resources", "eco_examples",
         "interests", "notices", "notice_interests", "notice_files", "gestiones", "tasks", "stage_history", "inbox_items", "drafts"]
print("begin;")
print("alter table interests disable trigger user;")
for t in orden:
    f = os.path.join(carpeta, f"{prefijo}-{t}.json")
    filas = json.load(open(f))[0]["coalesce"]
    if t in ("cc_rules", "catalog_values", "resources"):
        print(f"delete from {t};")
    if not filas:
        continue
    datos = json.dumps(filas, ensure_ascii=False).replace("'", "''")
    print(f"insert into {t} select * from json_populate_recordset(null::{t}, '{datos}');")
print("alter table interests enable trigger user;")
print("commit;")

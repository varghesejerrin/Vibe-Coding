#!/usr/bin/env python3
"""Local seed helper. Reads rows.json (never committed), prints Firestore
document JSON, or writes jj_dashboard/current via REST if
FIREBASE_ACCESS_TOKEN is set. Usage: seed.py <rows.json>"""
import json, os, sys, urllib.request, datetime
rows=json.load(open(sys.argv[1]))
doc={"updatedAt":datetime.datetime.now().astimezone().isoformat(timespec="minutes"),"rows":rows}
token=os.environ.get("FIREBASE_ACCESS_TOKEN")
if not token:
    print(json.dumps(doc,indent=1)); print("\n# No token: paste into Firestore console, do not commit.",file=sys.stderr); sys.exit(0)
def fv(v):
    if isinstance(v,str): return {"stringValue":v}
    if isinstance(v,(int,float)): return {"doubleValue":v}
    if isinstance(v,list): return {"arrayValue":{"values":[fv(x) for x in v]}}
    if isinstance(v,dict): return {"mapValue":{"fields":{k:fv(x) for k,x in v.items()}}}
    raise TypeError(v)
body=json.dumps({"fields":{k:fv(v) for k,v in doc.items()}}).encode()
url="https://firestore.googleapis.com/v1/projects/photo-sorter-kjv/databases/(default)/documents/jj_dashboard/current"
req=urllib.request.Request(url,data=body,method="PATCH",headers={"Authorization":"Bearer "+token,"Content-Type":"application/json"})
print(urllib.request.urlopen(req).status)

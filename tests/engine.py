"""Runs the JavaScript engine in Node and returns its answers."""

import json
from pathlib import Path
import shutil
import subprocess

JS = Path(__file__).resolve().parents[1] / "dist" / "js"
RUNNER = """
const fs=require('fs'),vm=require('vm');const {sources,requests}=JSON.parse(fs.readFileSync(0,'utf8'));
vm.runInThisContext("const lang='en',L=(fr,en)=>en;"+sources.map(f=>fs.readFileSync(f,'utf8')).join('\\n')+';globalThis.EXAMPLES=EXAMPLES;globalThis.PileExport=PileExport;');
PileEngine.setLanguage('en');
const calls={
  defaults:()=>PileEngine.defaults(),solve:q=>PileEngine.solve(q.c,q.case||0),curve:q=>PileEngine.curve(q.y,q.z,q.c),
  section:q=>PileEngine.sectionFor(q.c,q.N),hp:q=>PileSection.hp(q.name,q.axis),group:q=>PileSection.groupMultiplier(q.group,q.D),
  validate:q=>PileEngine.validate(q.c),energy:q=>PileEngine.soilEnergy(q.y,q.z,q.c),tableEnergy:q=>PileEngine.tableEnergy(q.y,q.points),
  examples:()=>EXAMPLES.map(e=>({id:e.id,project:e.build()})),sample:q=>PileExport.sampleCurve(q.c,q.z),
  springCsv:q=>PileExport.buildSpringCsv(q.c,PileEngine.solve(q.c,0)),
};
console.log(JSON.stringify(requests.map(q=>{try{return calls[q.call](q);}catch(e){return {error:e.message,code:e.code,continuation:e.continuation};}})));
"""


def ask(*requests):
    sources = [
        str(JS / f"{name}.js") for name in ("section", "engine", "springs", "examples")
    ]
    run = subprocess.run(
        [shutil.which("node"), "-e", RUNNER],
        input=json.dumps({"sources": sources, "requests": requests}),
        text=True,
        capture_output=True,
        encoding="utf-8",
    )
    assert run.returncode == 0, run.stderr
    return json.loads(run.stdout)


def one(call, **options):
    return ask({"call": call, **options})[0]


def solve(project, case=0):
    result = one("solve", c=project, case=case)
    assert "error" not in result, result
    return result

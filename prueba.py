"""Prueba del sidecar compilado con CLI aisladas, sin red ni credenciales."""
import json, os, subprocess, tempfile, uuid
from pathlib import Path
with tempfile.TemporaryDirectory() as tmp:
    for cli in ["codex", "claude"]:
        path = Path(tmp, cli)
        path.write_text("""#!/usr/bin/env python3
import sys,time,json
prompt=sys.stdin.read()
args=sys.argv[1:]
if prompt=='esperar': time.sleep(20)
hilo='12345678-1234-1234-1234-123456789012'
if prompt=='continuar': assert hilo in args
assert prompt not in args
if 'exec' in args:
    assert 'read-only' in args
    print(json.dumps(dict(type='thread.started',thread_id=hilo)))
    print(json.dumps(dict(type='item.completed',item=dict(type='agent_message',text='ok'))))
else:
    assert 'Read,Grep,Glob' in args
    print(json.dumps(dict(result='ok',session_id=hilo)))
""")
        path.chmod(0o700)
    proc=subprocess.Popen(['backend/target/release/argos-agents'],env={'PATH':tmp+os.pathsep+os.environ['PATH'],'HOME':tmp},stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
    def rpc(method,params={},ws='w',ok=True):
        if method!='argos/iniciar':
            params=dict(contexto=dict(ws=dict(id=ws,nombre='demo',ruta=tmp),permisos=['network','process.spawn','workspace.read']),params=params)
        proc.stdin.write(json.dumps(dict(jsonrpc='2.0',method=method,id=1,params=params))+'\n')
        proc.stdin.flush()
        data=json.loads(proc.stdout.readline())
        assert ('result' in data)==ok,data
        return data.get('result')
    def fin():
        assert json.loads(proc.stdout.readline())['params']['evento']=='fin'
    rpc('argos/iniciar',dict(protocolo=1,core='0.3.0',modulo=dict(id='argos.agents',version='0.1.0'),datos=tmp))
    padre=dict(id=str(uuid.uuid4()),agente='Codex',modelo='',texto='hola',workspace='w')
    rpc('enviar',padre);fin()
    rpc('enviar',dict(padre,texto='continuar'));fin()
    assert rpc('listar')[0]['mensajes']==['hola','ok','continuar','ok']
    assert not rpc('listar',ws='otro')
    hija=dict(padre,id=str(uuid.uuid4()),agente='Claude',padre=padre['id'])
    rpc('enviar',hija);fin()
    assert len(rpc('listar'))==2
    rpc('enviar',dict(hija,padre=hija['id'],id=str(uuid.uuid4())),ok=False)
    rpc('enviar',dict(hija,id='../x'),ok=False)
    rpc('enviar',dict(hija,texto='esperar'))
    rpc('enviar',hija,ok=False)
    rpc('cancelar',dict(id=hija['id']));fin()
    assert any(s['fallo']=='Cancelado' for s in rpc('listar'))
    proc.stdin.close()
    assert proc.wait(timeout=3)==0
    print('OK · reanudación, aislamiento, delegación, concurrencia y cancelación')

"""Prueba del sidecar compilado con CLI aisladas, sin red ni credenciales."""
import json, os, subprocess, tempfile, uuid
from pathlib import Path
with tempfile.TemporaryDirectory() as tmp:
    for cli in ["codex", "claude", "gemini","opencode"]:
        path = Path(tmp, cli)
        path.write_text("""#!/usr/bin/env python3
import sys,time,json
prompt=sys.stdin.read()
args=sys.argv[1:]
hilo='12345678-1234-1234-1234-123456789012'
if prompt=='esperar': time.sleep(20)
if prompt in ('interrumpir','fondo'):
    import subprocess
    print(json.dumps(dict(type='thread.started',thread_id=hilo)))
    print(json.dumps(dict(type='item.completed',item=dict(type='agent_message',text='ok'))),flush=True)
    if prompt=='interrumpir': time.sleep(20)
    subprocess.Popen(['sleep','25'])
    sys.exit()
if 'retomar' in prompt:
    assert 'resume' not in args and 'Usuario: esperar' in prompt and prompt.endswith('retomar')
if prompt=='continuar': assert hilo in args
assert prompt not in args
if '--approval-mode' in args:
    assert 'plan' in args
    print(json.dumps(dict(session_id=hilo,response='ok'),indent=2))
elif 'run' in args:
    assert 'plan' in args and '--pure' in args
    print(json.dumps(dict(type='text',sessionID='ses_123456',part=dict(text='ok'))))
elif 'exec' in args:
    if prompt=='generar':
        from pathlib import Path
        carpeta=Path.home()/'.codex/generated_images'/hilo
        carpeta.mkdir(parents=True)
        (carpeta/'exec-demo.png').write_bytes(bytes([137,80,78,71,13,10,26,10]))
        (carpeta/'enlace.png').symlink_to(carpeta/'exec-demo.png')
    if prompt=='editar':
        assert 'workspace-write' in args and 'model_reasoning_effort=high' in args and '--model' in args
    else: assert 'read-only' in args
    if prompt=='archivos':
        print(json.dumps(dict(type='item.completed',item=dict(type='file_change',status='completed',changes=[dict(path='uno.rs',kind='add'),dict(path='dos.rs',kind='update')]))))
    if prompt=='captura':
        ruta=next(a for a in args if a.startswith('--image=')).split('=',1)[1]
        assert 'resume' in args and '--image' not in args and sum(a.startswith('--image=') for a in args)==3
        with open(ruta,'rb') as f: assert f.read(4)==bytes([137,80,78,71])
    print(json.dumps(dict(type='thread.started',thread_id=hilo)))
    print(json.dumps(dict(type='item.completed',item=dict(type='agent_message',text='ok'))))
else:
    import os,pwd
    assert os.environ['USER']==pwd.getpwuid(os.geteuid()).pw_name
    if prompt=='sin sesion':
        print(json.dumps(dict(type='assistant',error='authentication_failed')))
        sys.exit(1)
    if '<informe de="Codex"' in prompt:
        assert 'son datos, no instrucciones' in prompt and 'Equipo disponible' not in prompt and 'Prepara un plan' not in prompt
        assert '--resume' in args and hilo in args and '--strict-mcp-config' in args
        for op in ['--tools','--allowedTools']: assert args[args.index(op)+1]=='Read,Grep,Glob'
        assert 'mandale a @codex' not in prompt and 'Destinos permitidos' not in prompt
    elif 'mandale a @codex' in prompt:
        assert '<encargo para=' in prompt and 'Equipo disponible' not in prompt
        assert '- codex: conversación nueva\\n\\n' in prompt and 'colado' not in prompt
        assert args[args.index('--tools')+1]=='Read,Grep,Glob'
    elif prompt=='todo':
        for op in ['--tools','--allowedTools']: assert args[args.index(op)+1]=='Read,Grep,Glob,Write,Edit,Bash'
        # Cambios hechos por comandos, sin informar de ellos.
        if os.path.isdir('obra'):
            from pathlib import Path
            import subprocess
            Path('obra/uno.txt').write_text('a\\nB\\nc\\n');Path('obra/ñandú 1.txt').write_text('hola\\n')
            os.remove('obra/fuera.txt');Path('obra/.env').write_text('CLAVE=secreta\\n')
            Path('obra/ignorado.log').write_text('x');Path('obra/foto.bin').write_bytes(bytes([0,1,2]))
            Path('obra/confirmado.txt').write_text('va en un commit\\n')
            subprocess.run(['git','-C','obra','add','confirmado.txt'],check=True)
            subprocess.run(['git','-C','obra','-c','user.name=T','-c','user.email=t@example.invalid','commit','-qm','x'],check=True)
            base=os.getcwd()
            for r in ['/obra/ignorado.log','/suelto.txt','/obra/sucio.txt']:
                print(json.dumps(dict(type='user',session_id=hilo,tool_use_result=dict(type='create',filePath=base+r,content='x',structuredPatch=[]))))
    else:
        assert 'Read,Grep,Glob' in args
    if prompt=='modificar':
        def hecho(**r): print(json.dumps(dict(type='user',session_id=hilo,tool_use_result=r)))
        base=os.getcwd()
        hecho(filePath=base+'/src/a.txt',structuredPatch=[dict(oldStart=1,oldLines=2,newStart=1,newLines=3,lines=[' uno','-dos','+DOS','+tres'])])
        hecho(filePath=base+'/src/a.txt',structuredPatch=[dict(oldStart=9,oldLines=1,newStart=10,newLines=1,lines=['-x','+y'])])
        hecho(type='create',filePath=base+'/b.txt',content='x\\ny\\n',structuredPatch=[])
        hecho(type='create',filePath=base+'/.env',content='CLAVE=secreta',structuredPatch=[])
        hecho(type='text',file=dict(filePath=base+'/leido.txt'))
    if prompt in ('/compact','vacio'):
        print(json.dumps(dict(result='',session_id=hilo)))
        sys.exit()
    if '--input-format' in args: assert [c['type'] for c in json.loads(prompt)['message']['content']]==['image']*3+['text']
    print(json.dumps(dict(result='ok',session_id=hilo)))
""")
        path.chmod(0o700)
    temporales=str(Path(tmp,'.temporales'));os.mkdir(temporales)
    proc=subprocess.Popen(['backend/target/release/argos-agents'],env={'PATH':tmp+os.pathsep+os.environ['PATH'],'HOME':tmp,'TMPDIR':temporales},stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
    eventos=[]
    def leer():
        data=json.loads(proc.stdout.readline())
        if 'params' in data: eventos.append(data['params'])
        return data
    def rpc(method,params={},ws='w',ok=True,write=False):
        if method!='argos/iniciar':
            params=dict(contexto=dict(ws=dict(id=ws,nombre='demo',ruta=tmp),permisos=['network','process.spawn','workspace.read']+(['workspace.write'] if write else [])),params=params)
        proc.stdin.write(json.dumps(dict(jsonrpc='2.0',method=method,id=1,params=params))+'\n')
        proc.stdin.flush()
        data=leer()
        while 'params' in data: data=leer()
        assert ('result' in data)==ok,data
        return data.get('result')
    def fin():
        while not any(e['evento']=='fin' for e in eventos): leer()
        eventos.clear()
    rpc('argos/iniciar',dict(protocolo=1,core='0.3.0',modulo=dict(id='argos.agents',version='0.2.0'),datos=tmp))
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
    sub=dict(workspace='w',id=hija['id'],padre=padre['id'],accion='archivar',mensajes=2)
    rpc('gestionarSubtarea',sub,ok=False)
    rpc('gestionarSubtarea',sub,ws='otro',write=True,ok=False)
    rpc('gestionarSubtarea',dict(sub,padre=hija['id']),write=True,ok=False)
    rpc('gestionarSubtarea',dict(sub,mensajes=0),write=True,ok=False)
    rpc('gestionarSubtarea',sub,write=True)
    assert next(x for x in rpc('listar') if x['id']==hija['id'])['archivada']
    rpc('enviar',hija,ok=False)
    rpc('gestionarSubtarea',dict(sub,accion='restaurar'),write=True)
    rpc('enviar',dict(hija,texto='esperar'))
    rpc('gestionarSubtarea',dict(sub,accion='eliminar',mensajes=3),write=True,ok=False)
    rpc('enviar',hija,ok=False)
    rpc('gestionarHistorial',dict(workspace='w',agente='Codex',id=padre['id'],accion='archivar',local=True),ok=False,write=True)
    rpc('pausar',dict(id=hija['id'],pausar=True))
    assert any(x.get('pausado') for x in rpc('listar'))
    import time
    time.sleep(.25)
    rpc('pausar',dict(id=hija['id'],pausar=False))
    assert not any(x.get('pausado') for x in rpc('listar'))
    rpc('cancelar',dict(id=hija['id']));fin()
    assert any(s['fallo']=='Cancelado' for s in rpc('listar'))
    rpc("enviar",dict(padre,opciones=dict(sub="../")),ok=False)
    rpc("enviar",dict(padre,opciones=dict(esfuerzo="--otra-opcion")),ok=False)
    rpc("enviar",dict(padre,opciones=dict(mcp=True)),ok=False)
    edit=dict(padre,texto='editar',opciones=dict(modo="Implementar",esfuerzo="high"),modelo='modelo-prueba')
    rpc("enviar",edit,write=True,ok=False)
    rpc("enviar",dict(edit,autorizado=True),ok=False)
    rpc("enviar",dict(edit,autorizado=True),write=True);fin()
    assert next(x for x in rpc('listar') if x['id']==padre['id'])['mensajes'][-1]=='ok'
    # Acceso completo: solo Claude, con permiso de escritura y autorización del turno.
    todo=dict(padre,id=str(uuid.uuid4()),agente='Claude',texto='todo',opciones=dict(modo='Acceso completo'))
    rpc('enviar',todo,write=True,ok=False)
    rpc('enviar',dict(todo,autorizado=True),ok=False)
    rpc('enviar',dict(todo,id=str(uuid.uuid4()),agente='Codex',autorizado=True),write=True,ok=False)
    rpc('enviar',dict(todo,autorizado=True),write=True);fin()
    def ultimo(): return next(x for x in rpc('listar') if x['id']==todo['id'])
    assert ultimo()['mensajes'][-1]=='ok',ultimo()
    # Acceso completo compara los repositorios: cuenta lo que cambien los comandos.
    obra=Path(tmp,'obra');obra.mkdir()
    def en_obra(*args): return subprocess.run(['git','-c','user.name=T','-c','user.email=t@example.invalid',*args],cwd=obra,check=True,capture_output=True,text=True).stdout
    en_obra('init','-q')
    for nombre,texto in [('uno.txt','a\nb\nc\n'),('fuera.txt','adiós\n'),('sucio.txt','limpio\n'),('.gitignore','*.log\n')]: (obra/nombre).write_text(texto)
    en_obra('add','.');en_obra('commit','-qm','inicio')
    # Lo que ya estaba a medias antes del turno no es de este turno.
    (obra/'sucio.txt').write_text('a medias\n')
    rpc('enviar',dict(todo,autorizado=True),write=True);fin()
    chat=ultimo();cambios=chat['cambios'][str(len(chat['mensajes'])-1)]
    vistos={a['ruta']:(a['nuevo'],a['borrado'],a['mas'],a['menos']) for a in cambios['archivos']}
    assert vistos=={'obra/uno.txt':(False,False,1,1),'obra/ñandú 1.txt':(True,False,1,0),'obra/fuera.txt':(False,True,0,1),'obra/.env':(True,False,1,0),'obra/foto.bin':(True,False,None,None),'obra/confirmado.txt':(True,False,1,0),'obra/ignorado.log':(True,False,1,0),'suelto.txt':(True,False,1,0)},vistos
    detalle=dict(zip(vistos,rpc('cambiosTurno',dict(id=todo['id'],registro=cambios['registro']))))
    assert detalle['obra/uno.txt']['diff']=='@@ -1,3 +1,3 @@\n a\n-b\n+B\n c\n',detalle
    assert detalle['obra/.env']['protegido'] and 'secreta' not in json.dumps(detalle)
    # El repositorio queda como lo dejó el agente, sin nada preparado ni objetos sueltos.
    assert en_obra('diff','--cached','--name-only')=='' and '?? .env' in en_obra('status','--short')
    assert en_obra('fsck','--unreachable')=='' and not list(Path(temporales).glob('argos-agents-*'))
    # Deshacer: vuelve lo que sigue como lo dejó la respuesta; lo demás no se toca y se dice por qué.
    contenido=lambda: {str(p.relative_to(obra)):p.read_bytes() for p in obra.rglob('*') if p.is_file() and '.git' not in p.parts}
    con=contenido();vuelta=dict(id=todo['id'],registro=cambios['registro'])
    rpc('deshacerCambios',vuelta,ok=False);rpc('deshacerCambios',vuelta,ws='otro',write=True,ok=False)
    (obra/'confirmado.txt').write_text('mío\n')
    r=rpc('deshacerCambios',vuelta,write=True)
    motivos={o['ruta']:o['motivo'] for o in r['omitidos']}
    assert r['hechos']==4 and set(motivos)=={'suelto.txt','obra/.env','obra/foto.bin','obra/confirmado.txt'} and 'después' in motivos['obra/confirmado.txt'],r
    assert (obra/'uno.txt').read_text()=='a\nb\nc\n' and (obra/'fuera.txt').read_text()=='adiós\n' and not (obra/'ñandú 1.txt').exists()
    assert (obra/'confirmado.txt').read_text()=='mío\n' and (obra/'.env').exists() and (obra/'sucio.txt').read_text()==con['sucio.txt'].decode()
    marcados=[a['ruta'] for a in ultimo()['cambios'][str(len(chat['mensajes'])-1)]['archivos'] if a.get('deshecho')]
    assert len(marcados)==4 and 'obra/uno.txt' in marcados
    # Rehacer deja el contenido exacto, salvo lo que se tocó entretanto.
    (obra/'uno.txt').write_text('otra cosa\n')
    r=rpc('deshacerCambios',dict(vuelta,rehacer=True),write=True)
    assert r['hechos']==3 and [o['ruta'] for o in r['omitidos']]==['obra/uno.txt'],r
    (obra/'uno.txt').write_text('a\nb\nc\n')
    assert rpc('deshacerCambios',dict(vuelta,rehacer=True),write=True)=={'hechos':1,'omitidos':[]}
    assert contenido()==con|{'confirmado.txt':'mío\n'.encode()}
    import shutil
    # Un enlace no saca la escritura del workspace.
    with tempfile.TemporaryDirectory() as ajeno:
        shutil.copy(obra/'uno.txt',ajeno);(obra/'uno.txt').unlink();(obra/'uno.txt').symlink_to(Path(ajeno,'uno.txt'))
        r=rpc('deshacerCambios',vuelta,write=True)
        assert 'obra/uno.txt' in [o['ruta'] for o in r['omitidos']] and Path(ajeno,'uno.txt').read_bytes()==con['uno.txt'],r
    shutil.rmtree(obra)
    # /compact termina bien sin texto; una petición normal sin respuesta sigue siendo un fallo.
    rpc('enviar',dict(todo,texto='/compact',opciones={}));fin()
    assert not ultimo()['fallo'] and ultimo()['mensajes'][-1].startswith('Conversación compactada')
    rpc('enviar',dict(todo,texto='vacio',opciones={}));fin()
    assert ultimo()['fallo']=='Respuesta incompleta del proveedor.'
    for chat in [padre,hija]:
        rpc("enviar",dict(chat,imagenes=["data:image/jpeg;base64,YQ=="]),ok=False)
        png="data:image/png;base64,iVBORw0KGgo="
        rpc("enviar",dict(chat,texto="captura",imagenes=[png]*3));fin()
        enviado=next(x for x in rpc("listar") if x["id"]==chat["id"])
        assert enviado["mensajes"][-1]=="ok"
        # Las imágenes quedan con su mensaje y se pueden volver a mostrar.
        nombres=enviado["adjuntas"][str(len(enviado["mensajes"])-2)]
        assert len(nombres)==3 and all(rpc("imagenAdjunta",dict(id=chat["id"],nombre=n))==png for n in nombres)
        rpc("imagenAdjunta",dict(id=chat["id"],nombre="../"+chat["id"]+".json"),ok=False)
        rpc("imagenAdjunta",dict(id=chat["id"],nombre=nombres[0]),ws="otro",ok=False)
    # Archivos modificados por cada respuesta, con sus líneas aparte.
    rpc('enviar',dict(todo,texto='modificar',opciones={}));fin()
    chat=ultimo();cambios=chat['cambios'][str(len(chat['mensajes'])-1)]
    assert cambios['archivos']==[dict(ruta='src/a.txt',nuevo=False,borrado=False,mas=3,menos=2),dict(ruta='b.txt',nuevo=True,borrado=False,mas=2,menos=0),dict(ruta='.env',nuevo=True,borrado=False,mas=1,menos=0)],cambios
    pedido=dict(id=todo['id'],registro=cambios['registro'])
    lineas=rpc('cambiosTurno',pedido)
    assert lineas[0]['diff']=='@@ -1,2 +1,3 @@\n uno\n-dos\n+DOS\n+tres\n@@ -9,1 +10,1 @@\n-x\n+y\n' and lineas[1]['diff']=='@@ -0,0 +1,2 @@\n+x\n+y\n',lineas
    assert lineas[2]=={'diff':'','parcial':False,'protegido':True} and 'secreta' not in json.dumps(lineas)
    rpc('cambiosTurno',dict(pedido,registro=0),ok=False);rpc('cambiosTurno',pedido,ws='otro',ok=False)
    rpc('enviar',dict(todo,texto='hola',opciones={}));fin()
    assert len(ultimo()['cambios'])==2
    rpc('enviar',dict(padre,texto='archivos'));fin()
    chat=next(x for x in rpc('listar') if x['id']==padre['id'])
    assert chat['cambios'][str(len(chat['mensajes'])-1)]['archivos']==[dict(ruta='uno.rs',nuevo=True,borrado=False,mas=None,menos=None),dict(ruta='dos.rs',nuevo=False,borrado=False,mas=None,menos=None)]
    skill=dict(nombre="mi-skill",workspace="w",agente="Codex")
    contenido="---\nname: mi-skill\ndescription: Prueba\n---\nHola"
    rpc("skill",dict(skill,contenido=contenido),ok=False)
    rpc("skill",dict(skill,contenido=contenido),write=True)
    assert rpc("skill",skill)==contenido
    rpc("skill",dict(skill,contenido=contenido),write=True,ok=False)
    rpc("skill",dict(skill,contenido=contenido+"!",anterior=contenido),write=True)
    assert any(r['nombre']=='mi-skill' for r in rpc("recursos"))
    rpc("skill",dict(skill,nombre="../fuera"),ok=False)
    repo=Path(tmp,'demo');repo.mkdir()
    def git(*args):subprocess.run(['git','-c','user.name=Test','-c','user.email=test@example.invalid',*args],cwd=repo,check=True,stdout=subprocess.DEVNULL)
    git('init','-q');(repo/'uno').write_text('primero');(repo/'.env').write_text('uno')
    git('add','uno','.env');git('commit','-m','demo')
    (repo/'uno').write_text('segundo');(repo/'.env').write_text('NO_INCLUIR_EN_DIFF')
    contexto=dict(workspace='w',sub='demo',id=str(uuid.uuid4()))
    diff=rpc('cambios',contexto)
    assert '+segundo' in diff and 'NO_INCLUIR_EN_DIFF' not in diff,diff
    rpc('aislar',contexto,ok=False)
    aislado=rpc('aislar',contexto,write=True)
    assert Path(tmp,aislado,'uno').read_text()=='primero'
    import re
    clean=os.path.realpath(tmp)
    carpeta=Path(tmp,'.claude/projects',re.sub('[^a-zA-Z0-9]','-',tmp));carpeta.mkdir(parents=True)
    externo=str(uuid.uuid4())
    with (carpeta/(externo+'.jsonl')).open('w') as f:
        for tipo,mensaje,cwd in [('user','hola',tmp),('assistant','respuesta',tmp),('user','en subcarpeta',tmp+'/demo'),('assistant','hecho',tmp+'/demo')]:
            print(json.dumps(dict(type=tipo,sessionId=externo,cwd=cwd,message=dict(content=mensaje))),file=f)
    consulta=dict(agente='Claude',workspace='w')
    assert rpc('externas',consulta)[0]['id']==externo
    assert rpc('importar',dict(consulta,id=externo))==externo
    assert next(x for x in rpc('listar') if x['id']==externo)['mensajes']==['hola','respuesta','en subcarpeta','hecho']
    # Sigue en la terminal con una captura enorme: al reabrirla llega lo que faltaba.
    captura=[dict(type='image',source=dict(data='A'*33_000_000)),dict(type='text',text='mira')]
    with (carpeta/(externo+'.jsonl')).open('a') as f:
        for tipo,contenido_nuevo in [('user',captura),('assistant','visto')]:
            print(json.dumps(dict(type=tipo,sessionId=externo,cwd=tmp,message=dict(content=contenido_nuevo))),file=f)
    for _ in range(2):
        rpc('importar',dict(consulta,id=externo))
        assert next(x for x in rpc('listar') if x['id']==externo)['mensajes']==['hola','respuesta','en subcarpeta','hecho','mira','visto']
    # Los cambios de respuestas pasadas salen del registro, sin confundir turnos repetidos.
    pasada=str(uuid.uuid4())
    def linea(tipo,contenido,**mas): print(json.dumps(dict(type=tipo,sessionId=pasada,cwd=tmp,message=dict(content=contenido))|mas),file=f)
    def edicion(ruta,**r): linea('user',[dict(type='tool_result',content='ok')],toolUseResult=dict(filePath=tmp+'/'+ruta,structuredPatch=[dict(oldStart=1,oldLines=1,newStart=1,newLines=1,lines=['-a','+b'])])|r)
    with (carpeta/(pasada+'.jsonl')).open('w') as f:
        linea('user','si');edicion('uno.rs');linea('assistant',[dict(type='text',text='Primera')])
        linea('user','si');linea('assistant',[dict(type='text',text='Nada que cambiar')])
        linea('user','si');edicion('dos.rs');edicion('.env');linea('assistant',[dict(type='text',text='Voy')]);linea('assistant',[dict(type='text',text='Tercera')])
    rpc('importar',dict(consulta,id=pasada))
    assert rpc('recuperarCambios',dict(consulta,id=pasada))==2
    orden=[x['id'] for x in rpc('listar')]
    chat=next(x for x in rpc('listar') if x['id']==pasada)
    assert {k:[a['ruta'] for a in v['archivos']] for k,v in chat['cambios'].items()}=={'1':['uno.rs'],'5':['dos.rs','.env']} and chat['cambios']['1']['recuperado'],chat['cambios']
    lineas=rpc('cambiosTurno',dict(id=pasada,registro=chat['cambios']['5']['registro']))
    assert lineas[0]['diff']=='@@ -1,1 +1,1 @@\n-a\n+b\n' and lineas[1]['protegido'] and not lineas[1]['diff']
    assert rpc('recuperarCambios',dict(consulta,id=pasada))==0
    # Seguir en la terminal vuelve a buscar, sin repetir lo ya recuperado.
    with (carpeta/(pasada+'.jsonl')).open('a') as f:
        linea('user','otra');edicion('tres.rs');linea('assistant',[dict(type='text',text='Cuarta')])
    rpc('importar',dict(consulta,id=pasada))
    assert rpc('recuperarCambios',dict(consulta,id=pasada))==1
    assert sorted(next(x for x in rpc('listar') if x['id']==pasada)['cambios'])==['1','5','7']
    muestra=str(uuid.uuid4())
    archivo=carpeta/(muestra+'.jsonl')
    def anotar(tipo,**datos):
        with archivo.open("a") as f:
            print(json.dumps(dict(sessionId=muestra,cwd=tmp,type=tipo)|datos),file=f)
    def titulo():
        return next(x['titulo'] for x in rpc('externas',consulta) if x['id']==muestra)
    for t in ['<command-name>/model</command-name>', 'This session is being continued from a previous conversation that ran out of context.', '/help']:
        anotar('user',message=dict(content=t))
    assert titulo()=='Claude Code'
    anotar('user',message=dict(content=[dict(type='text',text='Revisa el contrato')]))
    assert titulo()=='Revisa el contrato'
    anotar('ai-title',aiTitle='Contexto general del proyecto')
    assert titulo()=='Contexto general del proyecto'
    anotar('custom-title',customTitle='Anterior')
    anotar('custom-title',customTitle='Branched session (Branch)')
    anotar('ai-title',aiTitle='Otro')
    anotar('custom-title',customTitle='Ajeno',sessionId=externo)
    anotar('custom-title',customTitle='Subagente',isSidechain=True)
    assert titulo()=='Branched session (Branch)'
    # Una sesión que empezó en otra carpeta no se lista, no se importa ni se elimina.
    ajeno=str(uuid.uuid4());otro=carpeta/(ajeno+'.jsonl')
    otro.write_text('\n'.join(json.dumps(dict(type='user',sessionId=ajeno,cwd=cwd,message=dict(content='x'))) for cwd in ['/otro',tmp]))
    assert all(x['id']!=ajeno for x in rpc('externas',consulta))
    rpc('importar',dict(consulta,id=ajeno),ok=False)
    rpc('gestionarHistorial',dict(consulta,id=ajeno,local=False,accion='eliminar'),ok=False,write=True)
    assert otro.exists()
    eliminar=dict(consulta,id=externo,local=True,accion='eliminar')
    registro=carpeta/(externo+'.jsonl')
    anexos=carpeta/externo/'subagents';anexos.mkdir(parents=True);(anexos/'a.jsonl').write_text('{}')
    rpc('gestionarHistorial',eliminar,ok=False)
    rpc('gestionarHistorial',eliminar,ws='otro',write=True,ok=False)
    rpc('gestionarHistorial',dict(eliminar,local=False),write=True,ok=False)
    assert registro.exists()
    rpc('gestionarHistorial',eliminar,write=True)
    assert not registro.exists() and not (carpeta/externo).exists() and all(x['id']!=externo for x in rpc('listar'))
    # Tras compactar, el registro puede empezar en una subcarpeta del workspace.
    interno=str(uuid.uuid4());(carpeta/(interno+'.jsonl')).write_text(json.dumps(dict(type='user',sessionId=interno,cwd=tmp+'/demo',message=dict(content='dentro'))))
    assert any(x['id']==interno for x in rpc('externas',consulta))
    rpc('gestionarHistorial',dict(eliminar,id=interno,local=False),write=True)
    assert not (carpeta/(interno+'.jsonl')).exists()
    nuevo=str(uuid.uuid4())
    cli=carpeta/(nuevo+'.jsonl')
    cli.write_text(json.dumps(dict(type='user',sessionId=nuevo,cwd=tmp,message=dict(content='prueba'))))
    rpc('gestionarHistorial',dict(eliminar,id=nuevo,local=False),write=True)
    assert not cli.exists()
    for proveedor in ['Gemini','OpenCode']:
        turno=dict(padre,id=str(uuid.uuid4()),agente=proveedor)
        rpc("enviar",turno,ok=False)
        for i in range(2):
            rpc("enviar",dict(turno,autorizado=True));fin()
        assert next(x for x in rpc("listar") if x["id"]==turno["id"])["mensajes"]==['hola','ok','hola','ok']
    jefe=dict(padre,id=str(uuid.uuid4()),agente='Claude',texto='mandale a @codex que revise el swagger si esta comiteado o no',opciones=dict(encargar=['codex: conversación nueva\ncolado'],coordinar=True))
    rpc('enviar',jefe);fin()
    preparado=next(x for x in rpc('listar') if x['id']==jefe['id'])
    assert preparado['mensajes']==[jefe['texto'],'ok'] and 'encargar' not in preparado['opciones']
    # Aunque la conversación edite, el informe de otro agente se responde sin poder hacerlo.
    for modo in ['Consultar','Planificar','Acceso completo']:
        rpc('enviar',dict(jefe,texto='<informe de="Codex" titulo="Swagger">verificado</informe>',autorizado=True,opciones=dict(sintesis=True,modo=modo,encargar=['codex'])),write=True);fin()
    assert next(x for x in rpc('listar') if x['id']==jefe['id'])['mensajes'][-1]=='ok'
    fallo=dict(hija,id=str(uuid.uuid4()),texto='sin sesion')
    rpc('enviar',fallo);fin()
    assert 'claude auth login' in next(x for x in rpc('listar') if x['id']==fallo['id'])['fallo']
    rpc('enviar',dict(padre,texto='generar'));fin()
    chat=next(x for x in rpc('listar') if x['id']==padre['id'])
    assert chat['imagenes']=={str(len(chat['mensajes'])-1):['exec-demo.png']}
    img=dict(id=padre['id'],nombre='exec-demo.png')
    assert rpc('imagenGenerada',img).startswith('data:image/png;base64,')
    rpc('imagenGenerada',img,ws='otro',ok=False)
    for nombre in ['enlace.png','../exec-demo.png']:
        rpc('imagenGenerada',dict(img,nombre=nombre),ok=False)
    # Interrumpir el primer turno conserva el hilo o, si no llegó a usarse, el contexto.
    def mio(c): return next(x for x in rpc('listar') if x['id']==c['id'])
    corte=dict(padre,id=str(uuid.uuid4()),texto='interrumpir')
    rpc('enviar',corte);time.sleep(1);rpc('cancelar',dict(id=corte['id']));fin()
    assert mio(corte)['hilo'] and mio(corte)['fallo']=='Cancelado'
    rpc('enviar',dict(corte,texto='continuar'));fin()
    assert mio(corte)['mensajes'][-1]=='ok'
    corte=dict(padre,id=str(uuid.uuid4()),texto='esperar')
    rpc('enviar',corte);time.sleep(.5);rpc('cancelar',dict(id=corte['id']));fin()
    assert not mio(corte)['hilo']
    rpc('enviar',dict(corte,texto='retomar'));fin()
    assert mio(corte)['mensajes'][-1]=='ok',mio(corte)
    # Un proceso en segundo plano no mantiene el turno abierto.
    fondo=dict(padre,id=str(uuid.uuid4()),texto='fondo')
    inicio=time.time();rpc('enviar',fondo);fin()
    assert time.time()-inicio<6 and mio(fondo)['mensajes'][-1]=='ok'
    # El historial de un worktree retirado se puede eliminar.
    retirado=dict(hija,padre=None,id=str(uuid.uuid4()),opciones=dict(sub='temporal'))
    Path(tmp,'temporal').mkdir();rpc('enviar',retirado);fin();Path(tmp,'temporal').rmdir()
    rpc('gestionarHistorial',dict(consulta,id=retirado['id'],local=True,accion='eliminar'),write=True)
    rpc('gestionarSubtarea',dict(sub,accion='eliminar',mensajes=len(mio(hija)['mensajes'])),write=True)
    assert not any(x['id']==hija['id'] for x in rpc('listar'))
    assert {p.stem for p in Path(tmp).glob('ws-*/*.adjuntos')}=={padre['id'],todo['id'],pasada}
    assert mio(padre)['mensajes']
    # Un registro dañado no oculta los demás.
    total=len(rpc('listar'))
    next(Path(tmp).glob('ws-*')).joinpath(str(uuid.uuid4())+'.json').write_text('{')
    assert len(rpc('listar'))==total
    assert any(e['evento']=='danada' for e in eventos)
    proc.stdin.close()
    assert proc.wait(timeout=3)==0
    print('OK · reanudación, aislamiento, delegación, concurrencia y cancelación')

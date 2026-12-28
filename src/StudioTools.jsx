import {Monitor, TrackImport} from './AudioTools.jsx'
import React from 'react'
import {createRoot} from 'react-dom/client'
import {createPortal} from 'react-dom'
import {Button, ButtonGroup, Input, ToggleButton, Tooltip} from '@heroui/react'
import {Button as MobileButton} from './components/ui/button'
import {Sheet, SheetTrigger, SheetContent, SheetHeader, SheetTitle, SheetDescription} from './components/ui/sheet'
import {ToggleGroup,ToggleGroupItem} from './components/ui/toggle-group'
import {installMobileShell,mobileLayout,subscribeMobileLayout} from './mobile-shell.js'
import {ShaderAccent} from './shader-accent.jsx'
import {getTheme,toggleTheme} from './mobile-theme.js'
import {
  FolderOpen, Image, Scan, Maximize, PanelsTopLeft, Pause, Play, Redo2, Save, Scaling,
  SkipBack, SkipForward, Undo2, Upload, Workflow, Music2, FileVideo, Layers3, SlidersHorizontal, LayoutTemplate, AudioLines, MoreHorizontal, Moon, Sun
} from 'lucide-react'

function Hint({text, children}) {
  return <Tooltip delay={400} closeDelay={100}>
    {children}
    <Tooltip.Content>{text}</Tooltip.Content>
  </Tooltip>
}

function useTheme(){
  const [theme,setTheme]=React.useState(getTheme)
  React.useEffect(()=>{const change=event=>setTheme(event.detail);window.addEventListener('phase-theme-change',change);return()=>window.removeEventListener('phase-theme-change',change)},[])
  return theme
}
function ProjectTools({state, actions}) {
  const theme=useTheme()
  const mobile=React.useSyncExternalStore(subscribeMobileLayout,mobileLayout)
  return <>
    <div className="project-id phase-shader-host">
      <ShaderAccent/>
      {!mobile && <a className="brand" href="./">ФАЗА</a>}
      <Hint text="Мои макеты">
        <Button id="projects" aria-label="Мои макеты" variant="ghost" onPress={actions.projects}>
          {mobile ? <strong className="brand">ФАЗА</strong> : <><FolderOpen /><span>Макеты</span></>}
        </Button>
      </Hint>
      <Input id="name" aria-label="Имя макета" maxLength={60} variant="secondary"
        autoComplete="off" enterKeyHint="done" spellCheck={false} inputMode="text" value={state.name} onChange={event => actions.rename(event.target.value)} />
      <MobileButton id="themeToggle" className="phase-theme-desktop" variant="ghost" size="icon"
        aria-label={theme==='dark'?'Светлая тема':'Тёмная тема'} title={theme==='dark'?'Светлая тема':'Тёмная тема'} onClick={toggleTheme}>
        {theme==='dark'?<Sun/>:<Moon/>}
      </MobileButton>
    </div>
    {!mobile && <>
      <ViewModes state={state} actions={actions}/>
      <div className="canvas-actions"><CanvasTools state={state} actions={actions} /></div>
    </>}
    <div className="project-end">
      <ButtonGroup className="history" aria-label="История" variant="ghost" size="sm">
        <Button id="undo" title="Отменить · Ctrl Z" isIconOnly aria-label="Отменить" isDisabled={!state.undo}
          onPress={() => actions.travel(false)}><Undo2 /></Button>
        <Button id="redo" title="Повторить · Ctrl Shift Z" isIconOnly aria-label="Повторить" isDisabled={!state.redo}
          onPress={() => actions.travel(true)}><Redo2 /></Button>
      </ButtonGroup>
      <div className="project-output">
        <Hint text="Сохранить макет · Ctrl S">
          <Button id="save" aria-label="Сохранить" size="sm" variant="ghost" onPress={actions.save}>
            <Save /><span>Сохранить</span>
          </Button>
        </Hint>
        {mobile && <MobileCommands state={state} actions={actions} />}
        <Button id="export" aria-label="Экспорт" size="sm" isDisabled={state.loading} onPress={actions.exportProject}>
          <Upload /><span>Экспорт</span>
        </Button>
      </div>
    </div>
  </>
}

function ViewModes({state,actions,command}) {
  const changeMode=action=>command ? command(action) : action
  function selectView(graph) {
    actions.graph(graph)
    if(command) {
      actions.focus(false)
      actions.panel('canvas')
    }
  }
  return <div role="group" aria-label="Рабочая область" className={command ? 'mode-options' : 'views'}>
    <ToggleButton id="simple" size="sm" variant="ghost" isSelected={state.simple}
      onChange={changeMode(()=>{if(command)actions.focus(false);actions.simple()})}>
      {command ? 'Быстро' : 'Simple'}
    </ToggleButton>
    <ToggleButton id="view" aria-label="Холст" size="sm" variant="ghost" isSelected={!state.graph&&!state.simple}
      onChange={changeMode(()=>selectView(false))}><Image/>Холст</ToggleButton>
    <ToggleButton id="graph" aria-label="Граф" size="sm" variant="ghost" isSelected={state.graph}
      onChange={changeMode(()=>selectView(true))}><Workflow/>Граф</ToggleButton>
  </div>
}

function RatioSelect({value,onChange}) {
  return (
    <select id="ratio" aria-label="Пропорции" value={value} onChange={event=>onChange(event.target.value)}>
      {['9:16','16:9','1:1','4:5','Свой размер'].map(size => <option key={size}>{size}</option>)}
    </select>
  )
}

function CanvasTools({state, actions}) {
  return <>
    <RatioSelect value={state.ratio} onChange={actions.ratio}/>
    <Hint text="Размер и поворот">
      <ToggleButton id="transformMode" size="sm" variant="ghost" isIconOnly
        aria-label="Размер и поворот" isSelected={state.transforming && !state.graph}
        onChange={actions.transform}><Scaling /></ToggleButton>
    </Hint>
    <Hint text="Скрыть или вернуть панели">
      <ToggleButton id="focusMode" size="sm" variant="ghost" isIconOnly
        aria-label={state.focus ? "Вернуть панели" : "Скрыть панели"} isSelected={state.focus} onChange={actions.focus}>
        <PanelsTopLeft />
      </ToggleButton>
    </Hint>
    <Hint text="На весь экран">
      <Button id="full" size="sm" variant="ghost" isIconOnly aria-label="На весь экран"
        onPress={actions.fullscreen}><Maximize /></Button>
    </Hint>
  </>
}

function Playback({state, actions}) {
  return <>
    <Button id="jumpStart" size="sm" variant="ghost" isIconOnly title="В начало" aria-label="В начало"
      onPress={actions.start}><SkipBack /></Button>
    <Button id="play" size="sm" isIconOnly isDisabled={state.loading}
      aria-label={state.playing ? 'Пауза' : 'Воспроизвести'} onPress={actions.play}>
      {state.playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
    </Button>
    <Button id="jumpEnd" size="sm" variant="ghost" isIconOnly title="В конец" aria-label="В конец"
      onPress={actions.end}><SkipForward /></Button>
  </>
}

const mobilePanels=[
  ['canvas','Холст',Scan],['layers','Слои',Layers3],['settings','Правки',SlidersHorizontal],
  ['library','Шаблоны',LayoutTemplate],['timeline','Трек',AudioLines]
]
function MobileNavigation({state,actions}) {
  function panel(key) {
    if(state.focus)actions.focus(false)
    if(state.graph || (state.simple && key!=='settings'))actions.graph(false)
    actions.panel(key)
  }
  return <nav aria-label="Разделы мобильной студии">
    <ToggleGroup value={state.focus ? [] : [state.panel]} onValueChange={value=>panel(value[0] || 'canvas')}
      aria-label="Разделы" className="phase-mobile-tabs" variant="default" spacing={1}>
      {mobilePanels.map(([key,title,Icon]) => <ToggleGroupItem key={key} type="button" value={key} data-mobile-panel={key}>
        <Icon aria-hidden="true" data-icon="inline-start"/><span>{title}</span>
      </ToggleGroupItem>)}
    </ToggleGroup>
  </nav>
}

function MobileCommands({state,actions}) {
  const [more,setMore]=React.useState(false)
  const theme=useTheme()
  function panel(key) {
    if(state.focus)actions.focus(false)
    actions.panel(key)
  }
  // Close the sheet before opening a native project/export dialog so that
  // each modal retains its own focus and Escape handling.
  const pendingCommand=React.useRef(null)
  const command=callback=>()=>{
    pendingCommand.current=callback
    setMore(false)
  }
  function finishTransition(open){
    if(open)return
    const callback=pendingCommand.current
    pendingCommand.current=null
    callback?.()
  }
  function changeRatio(value) {
    if(value==='Свой размер')command(()=>actions.ratio(value))()
    else actions.ratio(value)
  }
  return (
    <Sheet open={more} onOpenChange={setMore} onOpenChangeComplete={finishTransition}>
      <SheetTrigger render={<MobileButton id="mobileMore" type="button" variant="ghost" aria-label="Ещё команды"/>}>
        <MoreHorizontal aria-hidden="true" />
      </SheetTrigger>
      <SheetContent side="bottom" className="phase-mobile-command-sheet">
        <SheetHeader><SheetTitle>Команды студии</SheetTitle><SheetDescription className="sr-only">Режим работы, холст и проект</SheetDescription></SheetHeader>
        <div className="phase-mobile-command-panel">
          <ViewModes state={state} actions={actions} command={command}/>
          <label className="canvas-ratio">Пропорции холста
            <RatioSelect value={state.ratio} onChange={changeRatio}/>
          </label>
          <MobileButton id="transformMode" variant="ghost" aria-pressed={state.transforming && !state.graph}
            onClick={command(()=>{actions.transform(!state.transforming || state.graph);panel('canvas')})}>
            <Scaling/>Размер и поворот
          </MobileButton>
          <div className="phase-command-pair">
            <MobileButton variant="ghost" disabled={!state.undo} onClick={command(()=>actions.travel(false))}><Undo2 data-icon="inline-start"/>Отменить</MobileButton>
            <MobileButton variant="ghost" disabled={!state.redo} onClick={command(()=>actions.travel(true))}><Redo2 data-icon="inline-start"/>Повторить</MobileButton>
          </div>
          <MobileButton variant="ghost" onClick={command(actions.projects)}><FolderOpen data-icon="inline-start"/>Мои макеты</MobileButton>
          <MobileButton variant="ghost" onClick={command(()=>{panel('library');document.getElementById('toolLibrary')?.click()})}><LayoutTemplate data-icon="inline-start"/>Инструменты</MobileButton>
          <MobileButton variant="ghost" onClick={command(()=>actions.focus(!state.focus))}><PanelsTopLeft data-icon="inline-start"/>{state.focus?'Вернуть панели':'Режим фокуса'}</MobileButton>
          <MobileButton variant="ghost" onClick={command(actions.save)}><Save/>Сохранить макет</MobileButton>
          <MobileButton variant="ghost" onClick={command(toggleTheme)}>{theme==='dark'?<Sun data-icon="inline-start"/>:<Moon data-icon="inline-start"/>}{theme==='dark'?'Светлая тема':'Тёмная тема'}</MobileButton>
          <MobileButton variant="ghost" nativeButton={false} render={<a href="analog.html"/>}><AudioLines data-icon="inline-start"/>Analog</MobileButton>
        </div>
      </SheetContent>
    </Sheet>
  )
}

// Keep audio frames and canvas updates outside React. Only changed control state renders.
export function mountTools(actions) {
  installMobileShell(actions)
  const root = createRoot(document.querySelector('header'))
  const fullscreen = document.querySelector('#mobileExpand')
  const playback = document.querySelector('#playback')
  const audio = document.querySelector('#audioActions')
  const mobile = document.querySelector('#mobileTools')
  const trackImport = document.querySelector('#importTrack')
  let state = {panel:"layers",focus:false,name:'', ratio:'4:5', loading:true, graph:false, simple:false, transforming:false}
  return function update(changes) {
    state = {...state, ...changes}
    root.render(<>
      <ProjectTools state={state} actions={actions} />
      {createPortal(<MobileButton variant="ghost" aria-label="На весь экран" onClick={actions.fullscreen}><Maximize/></MobileButton>,fullscreen)}
      {createPortal(<Playback state={state} actions={actions} />, playback)}
      {createPortal(<MobileNavigation state={state} actions={actions} />,mobile)}
      {createPortal(<TrackImport loading={state.loading} onUpload={actions.upload} />,trackImport)}
      {createPortal(<>
        <Monitor onVolume={actions.volume} disabled={state.loading || state.silent} />
        <Button id="mute" size="sm" variant="ghost" isDisabled={state.loading} onPress={actions.mute}
          title={state.silent ? 'Вернуть трек' : 'Создать видео без музыки'}
          aria-label={state.silent ? 'Вернуть трек' : 'Без музыки'}>
          {state.silent ? <Music2 /> : <FileVideo />}<span>{state.silent ? 'Вернуть трек' : 'Без музыки'}</span>
        </Button>
      </>, audio)}
    </>)
  }
}

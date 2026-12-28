import {Monitor, TrackImport} from './AudioTools.jsx'
import React from 'react'
import {createRoot} from 'react-dom/client'
import {createPortal} from 'react-dom'
import {Button, ButtonGroup, Input, ToggleButton, Tooltip} from '@heroui/react'
import {
  Folder, Image, Maximize, PanelsTopLeft, Pause, Play, Redo2, Save, Scaling,
  SkipBack, SkipForward, Undo2, Upload, Workflow
} from 'lucide-react'

function Hint({text, children}) {
  return <Tooltip delay={400} closeDelay={100}>
    {children}
    <Tooltip.Content>{text}</Tooltip.Content>
  </Tooltip>
}

function ProjectTools({state, actions}) {
  return <>
    <a className="brand" href="./">ФАЗА</a>
    <nav aria-label="Редакторы"><b>Studio</b><a href="analog.html">Analog</a></nav>
    <ButtonGroup className="history" aria-label="История" variant="ghost" size="sm">
      <Button id="undo" isIconOnly aria-label="Отменить" isDisabled={!state.undo}
        onPress={() => actions.travel(false)}><Undo2 /></Button>
      <Button id="redo" isIconOnly aria-label="Повторить" isDisabled={!state.redo}
        onPress={() => actions.travel(true)}><ButtonGroup.Separator /><Redo2 /></Button>
    </ButtonGroup>
    <Input id="name" aria-label="Имя макета" maxLength={60} variant="secondary"
      value={state.name} onChange={event => actions.rename(event.target.value)} />
    <Button id="projects" size="sm" variant="ghost" onPress={actions.projects}>
      <Folder />Мои макеты
    </Button>
    <Hint text="Сохранить макет · Ctrl S">
      <Button id="save" size="sm" variant="outline" onPress={actions.save}><Save />Сохранить</Button>
    </Hint>
    <Button id="export" size="sm" isDisabled={state.loading} onPress={actions.exportProject}>
      <Upload />Экспорт
    </Button>
  </>
}

function CanvasTools({state, actions}) {
  return <>
    <div role="group" aria-label="Рабочая область" className="views flex gap-1">
      <ToggleButton id="view" size="sm" variant="ghost" isSelected={!state.graph}
        onChange={() => actions.graph(false)}><Image />Холст</ToggleButton>
      <ToggleButton id="graph" size="sm" variant="ghost" isSelected={state.graph}
        onChange={() => actions.graph(true)}><Workflow />Граф</ToggleButton>
    </div>
    <select id="ratio" aria-label="Пропорции" value={state.ratio} onChange={actions.ratio}>
      {['9:16','16:9','1:1','4:5','Свой размер'].map(size => <option key={size}>{size}</option>)}
    </select>
    <Hint text="Размер и поворот">
      <ToggleButton id="transformMode" size="sm" variant="ghost" isIconOnly
        aria-label="Размер и поворот" isSelected={state.transforming && !state.graph}
        onChange={actions.transform}><Scaling /></ToggleButton>
    </Hint>
    <Hint text="Скрыть или вернуть панели">
      <ToggleButton id="focusMode" size="sm" variant="ghost" isIconOnly
        aria-label="Скрыть панели" isSelected={state.focus} onChange={actions.focus}>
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
    <Button id="jumpStart" size="sm" variant="ghost" isIconOnly aria-label="В начало"
      onPress={actions.start}><SkipBack /></Button>
    <Button id="play" size="sm" isIconOnly isDisabled={state.loading}
      aria-label={state.playing ? 'Пауза' : 'Воспроизвести'} onPress={actions.play}>
      {state.playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
    </Button>
    <Button id="jumpEnd" size="sm" variant="ghost" isIconOnly aria-label="В конец"
      onPress={actions.end}><SkipForward /></Button>
  </>
}

// Keep audio frames and canvas updates outside React. Only changed control state renders.
export function mountTools(actions) {
  const root = createRoot(document.querySelector('header'))
  const bar = document.querySelector('.bar')
  const playback = document.querySelector('#playback')
  const audio = document.querySelector('#audioActions')
  const mobile = document.querySelector('#mobileTools')
  const trackImport = document.querySelector('#importTrack')
  let state = {panel:"layers",focus:false,name:'', ratio:'4:5', loading:true, graph:false, transforming:false}
  return function update(changes) {
    state = {...state, ...changes}
    root.render(<>
      <ProjectTools state={state} actions={actions} />
      {createPortal(<CanvasTools state={state} actions={actions} />, bar)}
      {createPortal(<Playback state={state} actions={actions} />, playback)}
      {createPortal(<div role="group" aria-label="Инструменты слоя">
        {[['layers','Слои'],['settings','Настройки'],['library','Шаблоны']].map(([key,title]) =>
          <ToggleButton key={key} variant="ghost" size="sm" isSelected={state.panel===key}
            onChange={() => actions.panel(key)}>{title}</ToggleButton>
        )}
      </div>,mobile)}
      {createPortal(<TrackImport loading={state.loading} onUpload={actions.upload} />,trackImport)}
      {createPortal(<>
        <Monitor onVolume={actions.volume} disabled={state.loading || state.silent} />
        <Button id="mute" size="sm" variant="outline" isDisabled={state.loading} onPress={actions.mute}>
          {state.silent ? 'Вернуть трек' : 'Без музыки'}
        </Button>
      </>, audio)}
    </>)
  }
}

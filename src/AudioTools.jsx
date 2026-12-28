import React, {useRef, useState} from 'react'
import {Slider} from '@base-ui/react/slider'
import {Button, Tooltip} from '@heroui/react'
import {AudioLines, CloudUpload, Volume2, VolumeX} from 'lucide-react'

// Local SpotlightCard interaction adapted from React Bits for one upload target.
export function TrackImport({loading, onUpload}) {
  function spotlight(event) {
    if (event.pointerType !== 'mouse') return
    const node = event.currentTarget
    const rect = node.getBoundingClientRect()
    node.style.setProperty('--x', event.clientX - rect.left + 'px')
    node.style.setProperty('--y', event.clientY - rect.top + 'px')
  }
  return <div className="spotlight" onPointerMove={spotlight}>
    <Button id="upload" variant="ghost" fullWidth onPress={onUpload} aria-busy={loading}>
      <AudioLines aria-hidden="true" />
      <span>{loading ? 'Загрузка…' : 'Загрузить трек'}<small>MP3, WAV и другие</small></span>
      <CloudUpload aria-hidden="true" />
    </Button>
  </div>
}

// Single-channel adaptation of coss ui Slider with a compact monitor control.
export function Monitor({onVolume, disabled}) {
  const [level,setLevel] = useState(100)
  const previous = useRef(100)
  function change(value) {
    if (value) previous.current = value
    setLevel(value)
    onVolume(value / 100)
  }
  return <div className="monitor">
    <Tooltip delay={300}>
      <Button id="monitorMute" variant="ghost" size="sm" isIconOnly isDisabled={disabled}
        aria-label={level ? 'Приглушить прослушивание' : 'Вернуть громкость'}
        onPress={() => change(level ? 0 : previous.current)}>
        {level ? <Volume2 /> : <VolumeX />}
      </Button>
      <Tooltip.Content>Громкость прослушивания не влияет на экспорт</Tooltip.Content>
    </Tooltip>
    <Slider.Root min={0} max={100} value={level} onValueChange={change}
      disabled={disabled} thumbAlignment="edge" className="volume">
      <Slider.Control className="volume-control">
        <Slider.Track className="volume-track">
          <Slider.Indicator className="volume-fill" />
          <Slider.Thumb className="volume-thumb" getAriaLabel={() => 'Громкость прослушивания'} />
        </Slider.Track>
      </Slider.Control>
    </Slider.Root>
    <span aria-hidden="true">{level}%</span>
  </div>
}

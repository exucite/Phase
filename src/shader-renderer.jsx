import React from 'react'
import {Shader, LinearGradient} from 'shaders/react'

export function AccentRenderer({start,end,onReady,onUnavailable}){
 return <Shader className="phase-shader-accent__render" maxPixelRatio={1}
  disableTelemetry={true} onReady={onReady} onUnavailable={onUnavailable}>
  <LinearGradient colorA={start} colorB={end} angle={35} colorSpace="oklch"/>
 </Shader>
}

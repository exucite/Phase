import * as mp4 from './node_modules/mp4-muxer/build/mp4-muxer.mjs'
import * as webm from './node_modules/webm-muxer/build/webm-muxer.mjs'

const sampleRate=48000

export async function chooseFormat(width,fps,height=width*16/9,sound=true,settings={}){
  if(!window.VideoEncoder || (sound && !window.AudioEncoder))return
  const pixels=width*height
  const tier=[720,1080,1440,2160].find(n=>pixels<=n*n*16/9) || 2160
  // H.264 levels 3.1 through 5.2, accounting for macroblocks per second.
  const level={
    720:fps>30?'20':'1f',
    1080:fps>30?'2a':'28',
    1440:fps>30?'33':'32',
    2160:fps>30?'34':'33'
  }[tier]
  const base=Math.round(({720:5,1080:10,1440:18,2160:40}[tier])*1e6*(fps>30?1.5:1))
  const bitrate=settings.bitrate||Math.round(base*(settings.quality||1))
  const codecs={
    avc:['avc1.4200'+level,'avc'],
    vp8:['vp8','V_VP8'],
    vp9:['vp09.00.51.08','V_VP9'],
    av1:['av01.0.13M.08','V_AV1']
  }
  for(const id of settings.codec&&settings.codec!=='auto'?[settings.codec]:['avc','vp8','vp9']){
    if(!Object.hasOwn(codecs,id))continue
    const [codec,muxCodec]=codecs[id]
    const useMp4=id==='avc'
    const video={codec,width,height,framerate:fps,bitrate}
    const audio={codec:useMp4?'mp4a.40.2':'opus',numberOfChannels:2,sampleRate,bitrate:128000}
    try{
      const [v,a]=await Promise.all([VideoEncoder.isConfigSupported(video),sound?AudioEncoder.isConfigSupported(audio):{supported:true}])
      if(v.supported && a.supported)return {video,audio,useMp4,muxCodec,ext:useMp4?'mp4':'webm'}
    }catch{
      // Some platforms throw for unsupported profiles.
    }
  }
}

export async function encode(format,buffer,from,canvas,render,signal,duration=Math.min(15,buffer.duration-from),file){
  const {useMp4,video,audio}=format
  const {width,height,framerate:fps}=video
  const library=useMp4?mp4:webm
  const muxer=new library.Muxer({
    target:file?new library.FileSystemWritableFileStreamTarget(file):new library.ArrayBufferTarget(),
    video:{codec:format.muxCodec,width,height,frameRate:fps},
    ...(buffer?{audio:{codec:useMp4?'aac':'A_OPUS',numberOfChannels:2,sampleRate}}:{}),
    firstTimestampBehavior:'offset',
    ...(useMp4?{fastStart:file?false:'in-memory'}:{})
  })
  const length=Math.round(duration*sampleRate)
  let pcm,blockStart=0
  async function audioBlock(offset){
    const offline=new OfflineAudioContext(2,Math.min(sampleRate*10,length-offset),sampleRate)
    const track=offline.createBufferSource()
    track.buffer=buffer
    track.connect(offline.destination)
    track.start(0,from+offset/sampleRate)
    return offline.startRendering()
  }
  let failure
  const error=e=>{failure=e}
  const v=new VideoEncoder({output:(...args)=>muxer.addVideoChunk(...args),error})
  const a=buffer && new AudioEncoder({output:(...args)=>muxer.addAudioChunk(...args),error})
  try{
    v.configure(video)
    a?.configure(audio)
    const step=sampleRate/fps
    for(let i=0;i<length;i+=step){
      while(signal.paused){signal.throwIfAborted();await new Promise(r=>setTimeout(r,80))}
      signal.throwIfAborted()
      if(failure)throw failure
      const timestamp=Math.round(i*1e6/sampleRate)
      const n=Math.min(step,length-i)
      if(buffer){
        if(!pcm || i>=blockStart+pcm.length){
          blockStart=i
          pcm=await audioBlock(i)
        }
        const data=new Float32Array(2*n)
      for(let channel=0;channel<2;channel++)
        data.set(pcm.getChannelData(channel).subarray(i-blockStart,i-blockStart+n),channel*n)
      const samples=new AudioData({timestamp,data,numberOfFrames:n,numberOfChannels:2,sampleRate,format:'f32-planar'})
      a.encode(samples)
      samples.close()
      }
      render(i/sampleRate,i/length)
      const frame=new VideoFrame(canvas,{timestamp,duration:Math.round(n*1e6/sampleRate)})
      v.encode(frame,{keyFrame:i%sampleRate===0})
      frame.close()
      if(i%(step*5)===0)await new Promise(resolve=>setTimeout(resolve,0))
      while(v.encodeQueueSize>3||a?.encodeQueueSize>12){
        signal.throwIfAborted()
        if(failure)throw failure
        await new Promise(resolve=>setTimeout(resolve,5))
      }
    }
    await Promise.all([v.flush(),a?.flush()])
    if(failure)throw failure
    muxer.finalize()
    if(file)return
    return new Blob([muxer.target.buffer],{type:'video/'+format.ext})
  }finally{
    if(v.state!=='closed')v.close()
    if(a && a.state!=='closed')a.close()
  }
}


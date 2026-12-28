import {fields,shaders} from './modules.js'
import {toolCatalog} from './tool-library.js'
import {threeKinds} from './three-model.js'
export const generators={knot:'Орбита 3D',wave:'Лента',dust:'Частицы',rings:'Тоннель',grid:'Рельеф',fluid:'Жидкость',vortex:'Вихревой поток',bars:'Спектр',type:'Текст',image:'Изображение',shader:'Шейдер GLSL'}
export const effects=['Свечение','Эхо','Размытие','Инверсия','Оттенок','Контраст','Насыщенность','Монохром','Сепия','Зеркало','Растр','Сдвиг','Волна','Пиксели','Калейдоскоп','Вращение']

Object.assign(generators,Object.fromEntries(Object.entries(fields).map(([id,[label]])=>[id,label])),threeKinds)
effects.push(...Object.keys(shaders),'Feedback','Echo','Trails','Motion Blur','Frame Delay')
export const registry=new Map()
for(const [kind,name] of Object.entries(generators)){
 registry.set(kind,{name,version:1,category:'generator',code:fields[kind]?.[1],parameters:{power:'Сила',speed:'Скорость',response:'Отклик'}})
}
for(const id of Object.keys(threeKinds)){const entry=registry.get(id);entry.collection='3d';entry.renderer='three'}
for(const name of effects)registry.set(name,{name,version:1,category:'effect',code:shaders[name],parameters:{value:'Интенсивность'}})

for(const entry of toolCatalog){
 const module=registry.get(entry.id)
 if(module)Object.assign(module,{collection:entry.collection,roadmapName:entry.title})
}

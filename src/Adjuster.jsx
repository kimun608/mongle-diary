import React from 'react'
import {Minus,Plus} from 'lucide-react'
import './adjuster.css'

// Let the native range handle touch, keyboard controls and screen readers.
// The rail and the scale share the same inset as the thumb's center.
export function Adjuster({label,value,valueText,min=0,max,step=5,slide,down,up,marks,disabled=false}){
  const fixed=disabled||min>=max
  const position=fixed?0:Math.max(0,Math.min(100,(value-min)/(max-min)*100))
  return <div className="adjuster">
    <button type="button" className="adjust-step" aria-label={down.label} disabled={!down.run} onClick={down.run}>
      <Minus size={20} aria-hidden="true"/>
    </button>
    <div className="adjust-track" style={{'--fill':position+'%'}}>
      <input type="range" min={min} max={max} step={step} value={value} disabled={fixed}
        aria-label={label} aria-valuetext={valueText} onChange={event=>slide(Number(event.target.value))}/>
      {!fixed&&<div className="adjust-marks">
        {marks.map(({value:n,text,name},index)=>
          <button key={index} type="button" aria-label={name} onClick={()=>slide(n)}
            style={{left:(n-min)/(max-min)*100+'%'}}>{text}</button>
        )}
      </div>}
    </div>
    <button type="button" className="adjust-step" aria-label={up.label} disabled={!up.run} onClick={up.run}>
      <Plus size={20} aria-hidden="true"/>
    </button>
  </div>
}

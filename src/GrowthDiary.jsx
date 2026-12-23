import React,{useMemo,useState} from 'react'
import {Baby,BookHeart,ChartNoAxesCombined,ChevronRight,Plus,Ruler,Scale,Sparkles} from 'lucide-react'
import {age} from './journal.js'
import {EntryAuthor} from './EntryAuthor.jsx'
import {growthMetrics,growthTitle,growthHistory} from './growth.js'
import {GrowthChart,useGrowthSex} from './GrowthChart.jsx'
import {ageDays,percentile,rankLabel} from './percentiles.js'
import './growth-diary.css'

const icons={height:Ruler,weight:Scale,head:Baby}
const dateLabel=day=>day.replaceAll('-','.')
const shortDate=day=>dateLabel(day).slice(2)

export function GrowthFields({item,change}){
  function update(key,raw){
    const growth={...item.growth}
    if(raw==='')delete growth[key]
    else growth[key]=Number(raw)
    change({growth})
  }
  return <div className="growth-fields">
    <p>측정값이나 성장 메모 중 하나만 입력해도 돼요.</p>
    <div>{growthMetrics.map(({key,label,unit})=><label key={key}>{label} ({unit})
      <input type="number" inputMode="decimal" min="0.001" step="0.001" placeholder="—"
        value={item.growth[key]??''} onChange={e=>update(key,e.target.value)}/>
    </label>)}</div>
    <label>성장 메모
      <textarea rows={3} maxLength={2000} value={item.text} onChange={e=>change({text:e.target.value})}
        placeholder="처음으로 혼자 앉았어요. 두 손으로 장난감을 잡고 한참 놀았어요."/>
    </label>
  </div>
}

function History({history,birth,edit,account}){
  const [filter,setFilter]=useState('timeline')
  const [limit,show]=useState(8)
  const entries=history[filter]
  return <section className="card panel growth-history">
    <header className="panel-title"><h2><BookHeart size={21}/>성장 이야기</h2>
      <small>{entries.length}건</small>
    </header>
    <div className="growth-filter" role="group" aria-label="성장 이야기 필터">
      {[['timeline','전체'],['measurements','신체 측정'],['memories','메모·놀이']].map(([type,label])=>
        <button key={type} type="button" aria-pressed={filter===type} onClick={()=>{setFilter(type);show(8)}}>{label}</button>)}
    </div>
    {!entries.length&&<div className="growth-empty">
      <BookHeart size={30}/><strong>아직 기록이 없어요</strong>
      <p>{filter==='measurements'?'키, 몸무게, 머리둘레를 기록하면 이곳에 모여요.':'처음 해낸 일과 놀이를 남겨 보세요. 성장 메모와 행동·놀이 기록을 함께 볼 수 있어요.'}</p>
    </div>}
    {entries.slice(0,limit).map(entry=>{
      const play=entry.type==='play'
      const Icon=play?Sparkles:growthMetrics.some(m=>entry.growth[m.key]>0)?Ruler:BookHeart
      const {months,days}=age(birth,entry.day)
      return <button className="growth-entry" key={entry.id} type="button" onClick={()=>edit(entry)}>
        <span className="growth-track"><i className={play?'is-play':''}><Icon size={17}/></i></span>
        <span className="growth-copy">
          <span className="growth-date"><time dateTime={entry.day+'T'+entry.time}>{dateLabel(entry.day)} · {entry.time}</time>
            <span>생후 {months?months+'개월 ':''}{days}일</span>
          </span>
          <b>{play?'행동·놀이':growthTitle(entry)}</b>
          {!!entry.text&&<span className="growth-note">{entry.text}</span>}
          <EntryAuthor entry={entry} account={account}/>
        </span>
        <ChevronRight size={17}/>
      </button>
    })}
    {entries.length>limit&&<button className="tint full" type="button" onClick={()=>show(limit+8)}>이전 기록 더 보기</button>}
  </section>
}

export function GrowthDiary({entries,day,birth,account,add,edit,change,advise}){
  const history=useMemo(()=>growthHistory(entries,birth,day),[entries,birth,day])
  const [sex,selectSex]=useGrowthSex(account)
  const [selected,select]=useState('')
  const metric=growthMetrics.find(({key})=>selected===key)||
    growthMetrics.find(({key})=>history.series[key].length)||growthMetrics[0]
  return <div className="growth-diary">
    <section className="card panel growth-measure">
      <header className="panel-title">
        <h2><ChartNoAxesCombined size={22}/>성장일지</h2>
        <button type="button" className="primary" onClick={()=>add()}><Plus size={17} aria-hidden="true"/>성장 기록</button>
      </header>
      <p className="growth-intro">{dateLabel(day)}까지의 최근 측정값{sex?' · WHO '+(sex==='boys'?'남아':'여아')+' 기준':''}</p>
      <div className="growth-pick" role="group" aria-label="그래프로 볼 항목">
        {growthMetrics.map(({key,label,unit})=>{
          const Icon=icons[key],entry=history.series[key][0]
          const rank=sex&&entry&&percentile(key,sex,ageDays(birth,entry.day),entry.growth[key])
          return <button type="button" key={key} aria-pressed={metric.key===key} onClick={()=>select(key)}>
            <span><Icon size={16}/>{label}</span>
            <b>{entry?entry.growth[key]:'—'}<small>{unit}</small></b>
            {rank&&<small className="latest-centile">{rankLabel(rank)}</small>}
            <small>{entry?shortDate(entry.day):'기록 없음'}</small>
          </button>
        })}
      </div>
      <GrowthChart key={metric.key} {...{metric,change,birth,day,sex}} select={selectSex} records={history.series[metric.key]}/>
      {advise&&<button className="tint full growth-advice" onClick={()=>advise('성장')}><Sparkles size={18}/>성장일지 AI 맞춤 추천</button>}
    </section>
    <History {...{history,birth,edit,account}}/>
  </div>
}

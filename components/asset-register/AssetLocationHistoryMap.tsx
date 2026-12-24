'use client';
import {useEffect,useRef,useState} from 'react';
import {loadLeaflet} from '../../lib/asset-location-map';
import {groupMapPins} from '../../app/asset-map/map-groups';
import styles from '../AssetLocationPickerMap.module.css';
import routeStyles from './AssetLocationHistoryMap.module.css';
type Props={onGroup?:(indices:number[]|null)=>void;focusPin?:{index:number}|null;onSelectPoint?:(index:number)=>void;points:Array<{latitude:number;longitude:number;label:string}>;stops?:Array<{latitude:number;longitude:number;label:string}>;routeSegments?:Array<Array<{latitude:number;longitude:number}>>};
export default function AssetLocationHistoryMap({points,focusPin,onGroup,routeSegments,stops,onSelectPoint}:Props){
 const groupHandler=useRef(onGroup);groupHandler.current=onGroup;
 const selectPoint=useRef(onSelectPoint);selectPoint.current=onSelectPoint;
 const node=useRef<HTMLDivElement>(null),runtime=useRef<any>(null);
 const [mode,setMode]=useState<'road'|'satellite'>('road'),[ready,setReady]=useState(false),[error,setError]=useState(''),[zoom,setZoom]=useState(5),[attempt,setAttempt]=useState(0);
 useEffect(()=>{let cancelled=false;let map:any;let observer:ResizeObserver|undefined;setReady(false);setError('');
  loadLeaflet().then(L=>{
   if(cancelled||!node.current)return;
   map=L.map(node.current,{zoomControl:false,minZoom:2,maxZoom:19,scrollWheelZoom:false});
   const road=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{referrerPolicy: "strict-origin", maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'});
   const satellite=L.tileLayer('https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Tiles &copy; Esri'});
   const labels=L.tileLayer('https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Labels &copy; Esri'});
   const pins:any[]=[];
   if(routeSegments){
    const renderer=L.canvas({padding:.5});
    routeSegments.forEach(segment=>{if(segment.length>1)L.polyline(segment.map(p=>[p.latitude,p.longitude]),{color:'#176348',weight:4,opacity:.8,lineCap:'round',lineJoin:'round',renderer}).addTo(map);});
    const stride=Math.max(1,Math.ceil(points.length/5000));
    points.forEach((p,i)=>{if(i%stride===0||i===points.length-1){
     const label=document.createElement('span');label.textContent=p.label;
     const dot=L.circleMarker([p.latitude,p.longitude],{radius:4,color:'#fff',weight:1.5,fillColor:'#176348',fillOpacity:1,renderer}).addTo(map).bindPopup(label);
     dot.on('mouseover',()=>dot.setRadius(6));dot.on('mouseout',()=>dot.setRadius(4));
    }});
    const marker=(p:{latitude:number;longitude:number;label:string},text:string,kind:'start'|'end'|'stop'|'combined',number?:number)=>{
     const badge=document.createElement('div');badge.className=routeStyles.routeMarker;badge.dataset.kind=kind;
     const symbol=document.createElement('span');symbol.className=routeStyles.markerSymbol;symbol.setAttribute('aria-hidden','true');
     if(kind==='stop')symbol.textContent=String(number);
     else {const shape=document.createElement('i');shape.className=kind==='end'?routeStyles.endShape:routeStyles.startShape;symbol.append(shape);}
     const label=document.createElement('span');label.className=routeStyles.markerLabel;label.textContent=text;badge.append(symbol,label);
     const popup=document.createElement('span');popup.textContent=p.label;
     L.marker([p.latitude,p.longitude],{icon:L.divIcon({html:badge,className:routeStyles.markerRoot,iconSize:[26,26],iconAnchor:[13,13],popupAnchor:[0,-16]}),title:text,alt:text,zIndexOffset:kind==='stop'?1000:1100}).addTo(map).bindPopup(popup);
    };
    stops?.forEach((p,i)=>marker(p,'Stop '+(i+1),'stop',i+1));
    if(points.length){
     const first=points[0],last=points[points.length-1];
     if(points.length===1)marker(first,'Recorded location','combined');
     else if(first.latitude===last.latitude&&first.longitude===last.longitude)marker(first,'Start / End','combined');
     else {marker(first,'Start','start');marker(last,'End','end');}
    }
   }
   const fit=()=>{if(points.length)map.fitBounds(points.map(point=>[point.latitude,point.longitude]),{padding:[75,75],maxZoom:16});else map.setView([-29,24],5);};fit();
   // Routes retain their original start, stop and end markers.
   const redraw=(index:number)=>{
    if(routeSegments)return;
    for(const pin of new Set(pins))pin.remove();
    pins.length=0;
    const indices=points.map((_,i)=>({i}));
    const groups=groupMapPins(indices,({i})=>map.project([points[i].latitude,points[i].longitude]),indices[index]);
    for(const group of groups){
     const members=group.map(item=>item.i);
     const active=members.includes(index);
     const first=active?index:members[0];
     const point=points[first];
     const grouped=members.length>1;
     const title=grouped?members.length+' saved locations nearby. Show records':point.label;
     const badge=document.createElement('span');
     badge.className=grouped?routeStyles.cluster:styles.pin;
     badge.style.background=active?'#0f5840':'#2263b4';
     const number=document.createElement('b');
     number.textContent=grouped?String(members.length)+'+':String(first+1);
     if(!grouped)number.style.transform='rotate(45deg)';
     number.style.color='white';
     number.style.font='800 12px Arial';
     badge.append(number);
     const icon=L.divIcon({className:styles.marker,html:badge,iconSize:[38,48],iconAnchor:[19,48]});
     const marker=L.marker([point.latitude,point.longitude],{icon,zIndexOffset:points.length+(active?2000:-first),title,alt:grouped?title:'Location '+(first+1)}).addTo(map);
     marker.getElement()?.setAttribute('aria-label',title);
     for(const i of members)pins[i]=marker;
     marker.on('click',()=>{
      groupHandler.current?.(grouped?members:null);
      selectPoint.current?.(first);
     });
    }
   };
   map.on('zoomend',()=>setZoom(map.getZoom()));
   runtime.current={pins,map,road,satellite,labels,fit,redraw};setZoom(map.getZoom());setReady(true);
   if(typeof ResizeObserver!=='undefined'){observer=new ResizeObserver(()=>map.invalidateSize({pan:false}));observer.observe(node.current);}map.invalidateSize();
  }).catch(()=>{if(!cancelled)setError('The map could not load. You can still browse recorded locations.');});
  return()=>{cancelled=true;observer?.disconnect();runtime.current=null;map?.remove();};
 },[attempt,points,routeSegments,stops]);
 useEffect(()=>{const r=runtime.current;if(!ready||!r)return;[r.road,r.satellite,r.labels].forEach(layer=>{if(r.map.hasLayer(layer))r.map.removeLayer(layer);});if(mode==='satellite'){r.satellite.addTo(r.map);r.labels.addTo(r.map);}else r.road.addTo(r.map);},[mode,ready]);
 useEffect(()=>{
  const active=runtime.current;
  if(ready&&active)active.redraw(focusPin?.index??0);
 },[ready,focusPin,points,zoom]);
 useEffect(()=>{
  if(!ready||!focusPin)return;
  const point=points[focusPin.index];
  if(point)runtime.current?.map.panTo([point.latitude,point.longitude],{animate:false});
 },[ready,focusPin,points]);
 return <div className={`${styles.frame} ${routeStyles.frame}`}>
  <div ref={node} className={styles.canvas} aria-label="Recorded asset locations"/>
  <div className={styles.layers} role="group" aria-label="Map style">{(['road','satellite'] as const).map(value=><button key={value} type="button" aria-pressed={mode===value} disabled={!ready} onClick={()=>setMode(value)}>{value==='road'?'Map':'Satellite'}</button>)}</div>
  <div className={`${styles.zoom} ${routeStyles.zoom}`} role="group" aria-label="Map zoom"><button type="button" aria-label="Zoom in" data-tooltip="Zoom in" disabled={!ready||zoom>=19} onClick={()=>runtime.current?.map.zoomIn()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg></button><button type="button" aria-label="Zoom out" data-tooltip="Zoom out" disabled={!ready||zoom<=2} onClick={()=>runtime.current?.map.zoomOut()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16"/></svg></button><button type="button" aria-label="Show all points" data-tooltip="Show all points" disabled={!ready} onClick={()=>{groupHandler.current?.(null);runtime.current?.fit();}}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/></svg></button></div>
  {!ready&&<div className={styles.status} role={error?'alert':'status'}>{error||'Loading map…'}{error&&<button type="button" onClick={()=>setAttempt(n=>n+1)}>Try again</button>}</div>}
 </div>;
}


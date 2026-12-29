// SPDX-License-Identifier: GPL-3.0-or-later
import { React } from "@webpack/common";
import { safeUrl } from "./extras";

const groups = [
    [
        ["player","Плеер","Player"],["lyricOffsetMs","Сдвиг текста, мс · минус задерживает","Lyrics offset, ms · negative delays"],
        ["fontStyle","Стиль","Style"],["randomStyle","Менять стиль с каждым треком","Shuffle style on track change"],
        ["emoji","Эмодзи перед строкой","Emoji prefix"],["template","Шаблон · {lyrics} {title} {artist}","Template · {lyrics} {title} {artist}"],
        ["maxStatusLength","Лимит символов","Character limit"],["showWaitingDots","Показывать проигрыши","Show instrumental breaks"],
        ["animateBreaks","Смена символов ♫ ♪ ♬","Cycle symbols ♫ ♪ ♬"],["revealWords","Появление слов по таймкодам","Reveal words using timed lyrics"],
        ["restoreStatus","Возвращать статус и эмодзи","Restore status and emoji"]
    ],[
        ["enableRpc","Показывать карточку","Show activity"],["rpcName","Название","Activity name"],["rpcShowAlbumArt","Обложка","Album art"],
        ["rpcShowWhenPaused","Карточка на паузе","Show on pause"],["pauseClearMinutes","Скрыть через, мин · 0 сразу","Clear after minutes · 0 immediately"],
        ["rpcListenButton","Первая кнопка","First button"],["listenLabel","Подпись","Label"],["listenUrl","HTTPS · пусто для ссылки на трек","HTTPS · blank for track link"],
        ["rpcShowPluginButton","Вторая кнопка","Second button"],["projectLabel","Подпись","Label"],["projectUrl","HTTPS · пусто для GitHub","HTTPS · blank for GitHub"],
        ["rpcAppId","ID приложения · пусто для встроенного","Application ID · blank for default"]
    ],[
        ["diskCache","Кеш текстов и обложек · 30 дней","Lyrics and cover cache · 30 days"],
        ["usePlainLyricsFallback","Без таймкодов · примерная синхронизация","Estimate timing for plain lyrics"],
        ["ovh","Искать обычный текст на lyrics.ovh","Look up plain lyrics on lyrics.ovh"],
        ["loadingText","Загрузка","Loading"],["noLyricsText","Нет текста","No lyrics"],["pausedPrefix","Пауза","Pause"],
        ["updateIntervalMs","Интервал проверки, мс","Refresh interval, ms"],["lyricsProxy","Прокси · пусто для системного","Proxy · blank for system"],
        ["debugLogging","Журнал диагностики","Debug log"]
    ]
];
const row: React.CSSProperties = {display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,flexWrap:"wrap"};
const control: React.CSSProperties = {background:"var(--background-mod-subtle, #30333b)",color:"var(--text-normal, #eee)",padding:"8px 10px",borderRadius:8,border:"1px solid var(--border-subtle, #6665)",fontSize:13,minWidth:0,maxWidth:"100%"};
const clock = (ms: number) => Math.floor(ms/60000)+":"+String(Math.floor(ms/1000)%60).padStart(2,"0");

export function Panel({api}: {api:any}) {
    const [page,setPage]=React.useState(0);
    const [,paint]=React.useReducer((n:number)=>n+1,0);
    const [note,setNote]=React.useState("");
    const [draft,setDraft]=React.useState<Record<string,string>>({});
    React.useEffect(()=>{const timer=setInterval(paint,400);return ()=>clearInterval(timer);},[]);
    const cfg=api.cfg, en=cfg.language==="en", tr=(ru:string,eng:string)=>en?eng:ru;
    const view=api.view(), track=view.track;
    function change(k:string,v:any) { api.set(k,v); paint(); }
    const button=(label:string,click:()=>void,active=false)=><button type="button" style={{...control,cursor:"pointer",...(active?{background:"#5865f2",color:"white"}:{})}} onClick={click}>{label}</button>;
    function pick(lrc=false) {
        const input=document.createElement("input");
        input.type="file"; input.accept=lrc?".lrc":".json";
        input.onchange=async()=>{
            const f=input.files?.[0]; if(!f)return;
            try {
                if(f.size>(lrc?512000:64000))throw Error("Size");
                await api.load(await f.text(), lrc,track);
                setDraft({});setNote(tr("Загружено","Loaded"));
            } catch {setNote(tr("Проверь файл и текущий трек","Check file and current track"));}
        };
        input.click();
    }
    function field(k:string) {
        const val=cfg[k];
        const list=k==="player"?[["auto",tr("Авто","Auto")],["Rustify","Rustify"],["Spotify","Spotify"]]:k==="fontStyle"?api.fonts:null;
        if(list)return <select style={{...control,maxWidth:"65%"}} value={val} onChange={e=>change(k,e.target.value)}>{list.map(([id,name]:string[])=><option style={{background:"#252730",color:"white"}} key={id} value={id}>{name}</option>)}</select>;
        if(typeof val==="boolean")return <input type="checkbox" checked={val} style={{accentColor:"#5865f2",width:19,height:19,cursor:"pointer"}} onChange={e=>change(k,e.target.checked)}/>;
        const numeric=typeof val==="number";
        return <input style={{...control,width:numeric?84:"100%"}} type={numeric?"number":"text"} maxLength={k==="emoji"?24:k.endsWith("Label")?32:512}
            value={draft[k]??val??""} onChange={e=>setDraft({...draft,[k]:e.target.value})}
            onKeyDown={e=>{if(e.key==="Enter")e.currentTarget.blur();}}
            onBlur={e=>{
                const v=e.target.value.trimEnd(), d={...draft};delete d[k];setDraft(d);
                if(k.endsWith("Url")&&!safeUrl(v)||k==="rpcAppId"&&v&&!/^\d{16,21}$/.test(v)){
                    setNote(tr("Проверь HTTPS-ссылку или ID","Check HTTPS link or ID"));return;
                }
                const min=k==="lyricOffsetMs"?-60000:k==="maxStatusLength"?1:k==="updateIntervalMs"?150:0;
                change(k,numeric?Math.min(k==="maxStatusLength"?128:60000,Math.max(min,Math.round(Number(v)||0))):k==="pausedPrefix"?e.target.value:v);
                setNote("");
            }}/>;
    }
    return <div style={{display:"grid",gap:12,color:"var(--text-normal)",fontSize:14}}>
        <div style={row}><strong>DiscordLyrics · {api.version}</strong>{button(en?"Русский":"English",()=>change("language",en?"ru":"en"))}</div>
        <div style={{background:"#171922",padding:15,borderRadius:14,color:"#ecedf5",display:"grid",gap:10,overflowWrap:"anywhere"}}>
            <div style={{...row,color:"#a6adca",fontSize:12}}><span>{tr("Предпросмотр","Preview")}</span><span>{view.source}</span></div>
            <div style={{borderRadius:12,padding:10,background:"#2c3041"}}>{view.status||tr("Нет активной строки","No active line")}</div>
            {track && view.card ? <>
            <strong>{tr("Слушает","Listening to")} {cfg.rpcName||"Spotify"}</strong>
            <div style={{...row,justifyContent:"flex-start"}}>
                {view.art&&<img src={view.art} width={66} height={66} style={{borderRadius:9}}/>}
                <div style={{flex:1,minWidth:100}}><b>{view.title}</b><div>{view.subtitle}</div>
                <div style={{...row,fontSize:12,color:"#a6adca"}}>{clock(track.progressMs)} <progress style={{flex:1,width:60,accentColor:"#82ddb7"}} value={track.progressMs} max={track.durationMs||1}/> {clock(track.durationMs)}</div></div>
            </div>
            {view.buttons?.map((b:string,i:number)=><a key={i} style={{...control,textAlign:"center",background:"#34394c",color:"#fff"}} href={view.urls[i]} target="_blank" rel="noopener noreferrer">{b}</a>)}
            </>:<span>{track?tr("Карточка скрыта","Activity hidden"):tr("Включи музыку для предпросмотра","Play music for a live preview")}</span>}
        </div>
        <div style={row}>{(en?["Lyrics","Activity","Data"]:["Текст","Карточка","Данные"]).map((t,i)=><React.Fragment key={t}>{button(t,()=>setPage(i),i===page)}</React.Fragment>)}</div>
        {IS_WEB && <span>{tr("Источник в браузере — Spotify Controls. Подключи Spotify к Discord.", "Browser playback uses Spotify Controls. Connect Spotify to Discord.")}</span>}
        {view.helper && <span>{tr("Для локального плеера установи", "Install for local playback:")} {view.helper}</span>}
        {groups[page].filter(([key]) => !IS_WEB || !["player","lyricsProxy","debugLogging","ovh"].includes(key)).map(([key,ru,eng])=><label key={key} style={row}><span>{tr(ru,eng)}</span>{field(key)}</label>)}
        {page===2&&<>
            <div style={row}>{button(tr("Загрузить LRC","Import LRC"),()=>pick(true))}{button(tr("Убрать LRC","Remove LRC"),async()=>{if(track){await api.removeLocal(track);setNote(tr("Локальный текст удалён","Local lyrics removed"));}})}{button(tr("Очистить кеш","Clear cache"),async()=>{await api.clear();setNote(tr("Кеш очищен","Cache cleared"));})}</div>
            <div style={row}>{button(tr("Экспорт JSON","Export JSON"),api.save)}{button(tr("Импорт JSON","Import JSON"),()=>pick())}{button(tr("Сброс","Reset"),()=>{if(confirm(tr("Сбросить настройки?","Reset settings?"))){api.reset();setDraft({});}})}</div>
            <small>{tr("LRC привязывается к текущему треку. Обычный текст распределяется равномерно. Прокси не экспортируется.","LRC is assigned to the current track. Plain text uses estimated timing. Proxy is excluded from export.")}</small>
        </>}
        {note&&<span role="status">{note}</span>}
    </div>;
}

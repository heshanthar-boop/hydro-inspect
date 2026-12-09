/** Measured, signed energy balance over matching submitted reading intervals. */
const DailyEnergyFlow = {
  selectedId:null,pinned:false,root:null,chart:null,rows:[],signature:'',
  finite(value) {return typeof value==='number' && Number.isFinite(value);},
  stage(input,output,hours) {
    const available=this.finite(input) && this.finite(output);
    const gap=available?Math.round((input-output)*1e8)/1e8:null;
    return {gap,rate:gap!==null && hours>0?gap/hours:null,percent:gap!==null && input>0?gap/input*100:null,review:gap!==null && gap<0};
  },
  intervals(records) {
    const complete=Daily.sort(records.filter(r=>!r.draft && !r._deleted));
    return complete.map(r=>{
      const d=Daily.calculate(r,complete);if(!d.previous)return null;
      const hours=d.days*24,v=d.values;
      return {id:r.id,start:Daily.stamp(d.previous),end:Daily.stamp(r),hours,values:v,
        first:this.stage(v.generation,v.transformer,hours),second:this.stage(v.transformer,v.cebImport,hours),
        total:this.stage(v.generation,v.cebImport,hours),warnings:d.warnings,
        local:!!r._pendingSync || !!d.previous._pendingSync};
    }).filter(Boolean);
  },
  format(value) {return this.finite(value)?value.toLocaleString('en-GB',{maximumFractionDigits:2}):'—';},
  time(stamp) {return stamp.replace('T',' ');},
  compact(stamp) {return stamp.slice(8,10)+'/'+stamp.slice(5,7)+' '+stamp.slice(11,16);},
  dispose() {this.chart?.destroy();this.chart=null;this.root=null;this.signature='';},
  update(root,records) {
    if(!root)return;
    const rows=this.intervals(records),signature=JSON.stringify(rows);
    if(this.root===root && this.signature===signature)return;
    this.chart?.destroy();this.chart=null;this.root=root;this.rows=rows;this.signature=signature;
    if(!this.pinned || !rows.some(r=>r.id===this.selectedId))this.selectedId=rows[0]?.id;
    this.render();
  },
  render() {
    const root=this.root;if(!root?.isConnected)return;
    this.chart?.destroy();this.chart=null;
    if(!this.rows.length){root.innerHTML='<div class="energy-flow-empty">Two submitted readings are needed to show generation, transformer and CEB energy flow.</div>';return;}
    const esc=Forms.esc,r=this.rows.find(row=>row.id===this.selectedId)||this.rows[0],index=this.rows.indexOf(r);
    const v=r.values,review=r.first.review||r.second.review;
    const missing=[v.generation,v.transformer,v.cebImport].some(n=>!this.finite(n));
    const max=Math.max(0,...[v.generation,v.transformer,v.cebImport].filter(n=>this.finite(n)));
    const node=(label,value,description,kind)=>`<article class="energy-flow-node ${kind}"><span>${label}</span><strong>${this.format(value)} <small>kWh</small></strong><div class="energy-stage-meter" role="img" aria-label="${label}: ${this.format(value)} kWh"><i style="width:${max>0 && this.finite(value)?Math.max(0,value/max*100):0}%"></i></div><p>${description}</p></article>`;
    const loss=(label,s,formula)=>`<article class="energy-gap-card ${s.review?'needs-review':''}"><h4>${label}</h4><span class="energy-gap-tag">${s.review?'Review · downstream is higher':s.gap===null?'Comparison unavailable':'Measured energy gap'}</span><strong>${this.format(s.gap)} <small>kWh</small></strong><div class="energy-gap-metrics"><div><span>Average per hour</span><b>${this.format(s.rate)} <small>kW</small></b></div><div><span>Of stage input</span><b>${this.format(s.percent)}<small>${s.percent===null?'':'%'}</small></b></div></div><p>${formula}</p></article>`;
    const bothPositive=r.first.gap!==null && r.second.gap!==null && r.first.gap>=0 && r.second.gap>=0 && r.total.gap>0;
    root.innerHTML=`<section class="energy-flow-view" aria-label="Record-to-record generation loss analysis">
      <div class="energy-flow-heading"><div><span class="eyebrow">FOLLOW THE GENERATED ENERGY</span><h3>Generation → transformer → CEB</h3><p>Compare matching meter-reading periods and see where the measured gap occurs.</p></div><span class="energy-flow-state ${review?'needs-review':''}">${review?'Check meter balance':missing?'Incomplete comparison':r.local?'Local · awaiting sync':'Synced reading period'}</span></div>
      <label class="form-label" for="energy-flow-period">Reading period<select class="form-select" id="energy-flow-period">${this.rows.map(row=>`<option value="${esc(row.id)}" ${row.id===r.id?'selected':''}>${esc(this.time(row.start))} → ${esc(this.time(row.end))}</option>`).join('')}</select></label>
      <div class="energy-period-nav"><button type="button" class="btn btn-outline" data-flow-step="1" ${index>=this.rows.length-1?'disabled':''}>← Older period</button><button type="button" class="btn btn-outline" data-flow-step="-1" ${index===0?'disabled':''}>Newer period →</button></div>
      <div class="energy-reading-span"><div><span>START READING</span><strong>${esc(this.time(r.start))}</strong></div><div><span>END READING</span><strong>${esc(this.time(r.end))}</strong></div><div><span>ELAPSED TIME</span><strong>${this.format(r.hours)} hours</strong></div></div>
      <p class="energy-time-note">Sri Lanka time · All energy below is in kWh. Panel meter changes are converted from MWh once.</p>
      <div class="energy-flow-chain">
        ${node('1 · Both generators',v.generation,'No.1 '+this.format(v.gen1)+' + No.2 '+this.format(v.gen2)+' kWh','generation')}
        ${node('2 · Transformer output',v.transformer,'Energy recorded by the transformer panel meter','transformer')}
        ${node('3 · CEB meter',v.cebImport,'CEB import register · same column as the source table','ceb')}
      </div>
      <div class="energy-gap-grid">${loss('Generators → transformer',r.first,'Generator total − transformer output')}${loss('Transformer → CEB',r.second,'Transformer output − CEB import register')}</div>
      <div class="energy-total-gap ${r.total.review?'needs-review':''}"><div><span>OVERALL MEASURED GAP</span><h4>Both generators → CEB</h4><strong>${this.format(r.total.gap)} <small>kWh</small></strong></div><div><span>Average over this period</span><strong>${this.format(r.total.rate)} <small>kW</small></strong><p>${this.format(r.total.percent)}${r.total.percent===null?'':'%'} of generator energy</p></div></div>
      ${bothPositive?`<div class="energy-gap-share" role="img" aria-label="Generators to transformer ${this.format(r.first.gap/r.total.gap*100)} percent of the total gap; transformer to CEB ${this.format(r.second.gap/r.total.gap*100)} percent"><span style="width:${r.first.gap/r.total.gap*100}%"></span><span style="width:${r.second.gap/r.total.gap*100}%"></span></div><p class="energy-share-key"><span>● Generators → transformer: ${this.format(r.first.gap/r.total.gap*100)}% of gap</span><span>● Transformer → CEB: ${this.format(r.second.gap/r.total.gap*100)}% of gap</span></p>`:''}
      ${review?'<p class="energy-balance-warning" role="status">A downstream meter recorded more energy than its upstream meter. Negative values are retained as a balance mismatch. Check readings, meter factors, meter changes and time alignment before treating this as equipment loss.</p>':''}
      ${missing?'<p class="energy-balance-warning">A required meter difference is unavailable. Missing or decreasing counters are not treated as zero loss.</p>':''}
      ${r.warnings.map(w=>`<p class="energy-balance-warning">${esc(w)}</p>`).join('')}
      <p class="energy-average-note"><strong>Per-hour meaning:</strong> energy gap ÷ ${this.format(r.hours)} elapsed hours = average kWh per hour (kW). This is the average for the whole reading period; the readings do not show which individual hours the loss occurred in.</p>
      <div class="energy-auxiliary"><span>LT meter change <strong>${this.format(v.lt)} kWh</strong></span><span>CEB export change <strong>${this.format(v.cebExport)} kWh</strong></span></div>
      <details class="energy-method"><summary>How these figures are calculated</summary><p>The CEB delivery stage uses the <strong>CEB import Δ</strong> column from this table. CEB export and LT are shown separately and are not deducted from these gaps. Meter differences can include station consumption, measurement error and reading-time differences; they do not isolate transformer heating or cable losses. Percentages use each stage’s upstream energy. The overall percentage uses both generators’ total.</p></details>
      <div class="energy-loss-trend"><h4>Average gap per hour across reading periods</h4><p class="form-hint">Two bars show where the gap occurs; the line shows the overall average. Red, negative bars indicate a meter-balance mismatch. Select a period above to inspect it. Swipe the chart sideways on a phone.</p><div class="chart-scroll"><div class="energy-loss-chart-frame"><canvas id="energy-loss-rate-chart" role="img" aria-label="Generators to transformer and transformer to CEB average gap per hour, with total average, in kilowatts"></canvas></div></div><p id="energy-loss-chart-coverage" class="form-hint"></p></div>
    </section>`;
    root.querySelector('#energy-flow-period').addEventListener('change',e=>{this.selectedId=e.target.value;this.pinned=true;this.render();});
    root.querySelectorAll('[data-flow-step]').forEach(b=>b.addEventListener('click',()=>{this.selectedId=this.rows[index+Number(b.dataset.flowStep)].id;this.pinned=true;this.render();}));
    const drawer=root.closest('details');
    if(drawer && !drawer.open)drawer.addEventListener('toggle',()=>{if(drawer.open && this.root===root)this.drawChart();},{once:true});
    else this.drawChart();
  },
  drawChart() {
    const root=this.root;if(!root?.isConnected)return;
    this.chart?.destroy();this.chart=null;
    const index=Math.max(0,this.rows.findIndex(r=>r.id===this.selectedId)),offset=Math.max(0,index-12);
    const data=this.rows.slice(offset,offset+24).reverse(),coverage=root.querySelector('#energy-loss-chart-coverage');
    coverage.textContent=`Showing ${data.length} of ${this.rows.length} reading periods · ${this.time(data[0].start)} → ${this.time(data[data.length-1].end)} · Sri Lanka time. Select an older period to move the chart window.`;
    if(typeof Chart==='undefined'){coverage.textContent+=' Trend chart library unavailable; the selected-period flow and source table remain available.';return;}
    const canvas=root.querySelector('#energy-loss-rate-chart');canvas.parentElement.style.minWidth=Math.max(430,data.length*120)+'px';
    const specs=[['first','Generators → transformer','#087f83'],['second','Transformer → CEB','#d48a18']];
    this.chart=new Chart(canvas,{type:'bar',data:{labels:data.map(r=>['From '+this.compact(r.start),'To '+this.compact(r.end)]),datasets:[
      ...specs.map(([key,label,color])=>({label,data:data.map(r=>r[key].rate),backgroundColor:data.map(r=>r[key].review?'#c34352':color),borderRadius:4,order:2})),
      {type:'line',label:'Overall average',data:data.map(r=>r.total.rate),borderColor:'#365dc3',backgroundColor:'#365dc3',borderWidth:2,pointRadius:data.map(r=>r.id===this.selectedId?6:3),pointBorderWidth:2,tension:0,order:1}
    ]},options:{responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:'index',intersect:false},plugins:{legend:{labels:{boxWidth:12,generateLabels:chart=>Chart.defaults.plugins.legend.labels.generateLabels(chart).map(label=>({...label,fillStyle:['#087f83','#d48a18','#365dc3'][label.datasetIndex],strokeStyle:['#087f83','#d48a18','#365dc3'][label.datasetIndex]}))}},tooltip:{callbacks:{
      title:items=>{const r=data[items[0].dataIndex];return [this.time(r.start)+' →',this.time(r.end),this.format(r.hours)+' elapsed hours'];},
      label:c=>c.dataset.label+': '+this.format(c.raw)+' kW (average)',
      afterLabel:c=>{const r=data[c.dataIndex],s=r[c.datasetIndex===0?'first':c.datasetIndex===1?'second':'total'];return ['Energy gap: '+this.format(s.gap)+' kWh',s.review?'Review: downstream is higher':s.gap===null?'Comparison unavailable':'Measured meter difference'];}
    }}},scales:{x:{ticks:{maxRotation:0,autoSkip:false,font:{size:11}}},y:{beginAtZero:true,title:{display:true,text:'Average energy gap per hour · kW'},grid:{color:c=>c.tick.value===0?'#4d6378':'#e6edf2',lineWidth:c=>c.tick.value===0?2:1}}}}});
  }
};

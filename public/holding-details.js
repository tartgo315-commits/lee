// Use the same original-currency unit price as the holding valuation.
function stockUnitQuoteHtml(p,v){
 if(p.type!=='stock_us')return '';
 const identity=WealthMath.stockIdentity(p),price=WealthMath.number(v.price),meta=typeof stockPriceSourceBySym!=='undefined'?stockPriceSourceBySym.get(identity.ticker):null;
 const valid=price!==null&&price>0,cached=meta?.source==='cache'||v.estimated&&!p.quoteReference,reference=!!p.quoteReference;
 const session=meta?.session||p.quoteSelection?.kind;
 const status=[typeof StockSessions!=='undefined'?StockSessions.labels[session]||'':'',!valid?'待更新':cached?'缓存':reference?'参考':meta?.delayed?'延迟':''].filter(Boolean).join(' · ');
 const value=identity.currency+' '+(valid?fmt(price,2):'—'),sources={nasdaq:'Nasdaq',yahoo:'Yahoo',twelve:'Twelve Data',finnhub:'Finnhub',cache:'本机缓存'};
 const at=meta?.quoteAt,stamp=Number.isFinite(at)&&at>0?' · 行情时间 '+new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(at))+'（北京时间）':'';
 const title=identity.ticker+' · 当前单价 '+value+' / 股 · '+(status||'最新可用报价')+' · '+(sources[meta?.provider||meta?.source]||'已保存报价')+stamp+'；每60秒尝试刷新，行情可能延迟，点击名称查看详情';
 return '<span class="holding-unit-price" title="'+escAttr(title)+'" aria-label="'+escAttr(title)+'">'+escOvHtml(value)+(status?'<small> · '+status+'</small>':'')+'</span>';
}
function assetTypeBadgeHtml(type){
 const types={stock_us:['股票 / ETF','stock'],term_deposit:['定存','deposit'],fund_cn:['基金 / 理财','fund'],gold:['黄金','gold'],cash:['现金 / 活期','cash'],in_transit:['在途','transit'],other:['其他','other']};
 const [label,tone]=types[type]||types.other;
 return '<span class="asset-type-badge asset-type-'+tone+'">'+label+'</span>';
}
function threeCurrencyHtml(cny){return '<span class="three-currency">'+['CNY','USD','AUD'].map(c=>'<span><small>'+c+'</small> '+fc(c==='CNY'?cny:fromCNY(cny,c),c,2)+'</span>').join('')+'</span>';}
function holdingRef(row){return row.manual?'m:us::'+row.account:'p:'+row.product.id;}
function compactHoldingHtml(row){
 const p=row.product,v=row.valuation,ref=holdingRef(row),stock=p.type==='stock_us',currency=stock?WealthMath.stockIdentity(p).currency:v.currency||p.currency||p.tdCur||p.fundCurrency||'CNY',profit=overviewHoldingProfit(row);
 const title=stock?WealthMath.stockIdentity(p).ticker:p.name||p.account||'资产';let meta=currency+(p.type==='other'?' 其他资产':' 现金');
 if(stock)meta=fmt(p.shares,4)+' 股 · 成本 '+fc(WealthMath.number(p.costPrice),currency,3)+' · 现价 '+fc(v.price,currency,2);
 else if(p.type==='fund_cn')meta=fmt(p.fundShares,4)+' 份 · 成本 '+fc(p.fundCost,currency,4)+' · '+(typeof fundNavLabel==='function'?fundNavLabel(p):'净值')+' '+fmt(v.price,4);
 else if(p.type==='gold')meta=fmt(p.grams,4)+' 克 · 成本 '+fc(p.goldCost,currency,2)+'/克 · 现价 '+fc(v.price,currency,2)+'/克';
 else if(p.type==='term_deposit')meta='本金 '+fc(WealthMath.depositTerms(p).principal,currency,2)+' · 年利率 '+p.rate+'% · 到期 '+(p.tdContractEnd||p.tdEnd||'待补');
 else if(p.type==='in_transit')meta='在途 · '+(p.transfer?.sourceAccount||p.account)+' → '+(p.transfer?.targetAccount||'转入账户');
 else if(p.updatedAt)meta+=' · 更新 '+p.updatedAt;
 const result=profit?.missing?'缺少成本':profit?(profit.amount>0?'+':'')+fc(profit.amount,currency,2)+' · '+profit.label:'详情 ›';
 return '<button type="button" class="finance-item"'+(p.id!==undefined?' data-product-id="'+escAttr(String(p.id))+'"':'')+' onclick=\'openHoldingDetails('+escAttr(JSON.stringify(ref))+')\'><span class="finance-item-title">'+escOvHtml(title)+stockUnitQuoteHtml(p,v)+(p.type==='gold'?goldUnitQuoteHtml(p):'')+(v.estimated&&p.type!=='stock_us'?'<small class="finance-quote-tag">缓存 / 暂估</small>':'')+'</span><strong class="finance-item-value">'+(v.complete?fc(v.amount,currency,2):'估值待补')+'</strong><span class="finance-item-meta">'+assetTypeBadgeHtml(p.type)+escOvHtml(meta)+'</span><span class="finance-item-result '+(profit&&!profit.missing?(profit.amount>=0?'pos':'neg'):'')+'">'+escOvHtml(result)+'</span></button>';
}
let holdingDetailsFocus=null;
function closeHoldingDetails(){document.getElementById('modal-holding-details')?.classList.remove('open');holdingDetailsFocus?.focus();}
function openHoldingDetails(ref){
 const manual=ref.startsWith('m:'),row=financeDisplayRows().find(r=>holdingRef(r)===ref),p=row?.product||D.products.find(p=>'p:'+p.id===ref);if(!p)return;
 const v=row?.valuation||WealthMath.productValue(p,valuationContext());let overlay=document.getElementById('modal-holding-details');if(!overlay){overlay=document.createElement('div');overlay.id='modal-holding-details';overlay.className='overlay';overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-labelledby','holding-details-title');document.body.append(overlay);overlay.addEventListener('click',e=>{if(e.target===overlay)closeHoldingDetails();});overlay.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();closeHoldingDetails();}if(e.key==='Tab'){const items=[...overlay.querySelectorAll('button')].filter(b=>!b.disabled),first=items[0],last=items.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}});}
 holdingDetailsFocus=document.activeElement;const items=[['账户',p.account||'未分类'],['账户地区',({cn:'中国境内',us:'美国',au:'澳洲'})[p.region]||'未登记'],['计价货币',v.currency||p.currency||p.tdCur||'—']];
 if(p.type==='stock_us')items.push(['交易市场',WealthMath.stockIdentity(p).market],['股票代码',WealthMath.stockIdentity(p).ticker],['持股数量',fmt(p.shares,6)+' 股'],['平均成本价',fc(p.costPrice,v.currency,4)],['当前估值单价',fc(v.price,v.currency,4)]);
 else if(p.type==='fund_cn')items.push(['基金代码',p.fundCode||'—'],['持有份额',fmt(p.fundShares,4)],['成本均价',fc(p.fundCost,v.currency,4)],[typeof fundNavLabel==='function'?fundNavLabel(p):'当前净值',fmt(v.price,4)]);
 else if(p.type==='gold')items.push(['持有克数',fmt(p.grams,4)],['成本均价',fc(p.goldCost,v.currency,2)],['当前估值单价',fc(v.price,v.currency,2)],['报价状态与来源',goldQuoteDescription(p)]);
 else if(p.type==='term_deposit'){const t=WealthMath.depositTerms(p);items.push(['本金',fc(t.principal,v.currency,2)],['年利率',p.rate+'%'],['开始日期',t.start||'—'],['到期日期',t.end||'—'],['计息方式',t.method+' · '+t.basis]);}
 if(p.stopLoss)items.push(['止损价',fc(p.stopLoss,v.currency,4)]);if(p.savingsInterest&&typeof SavingsEditor!=='undefined')items.push(['利率说明',SavingsEditor.text(p)]);if(p.tdPaidInterest)items.push(['已付利息',fc(p.tdPaidInterest,v.currency,2)]);if(p.costDate)items.push(['投入日期',p.costDate]);if(p.costFxToCny)items.push(['投入日汇率',p.costFxToCny+' CNY / '+v.currency]);if(p.updatedAt)items.push(['资料更新日期',p.updatedAt]);if(p.note)items.push(['备注',p.note]);
 const interestRows=p.type==='cash'&&row?financeAccountInterest(row):[];
 if(interestRows.length){items.push(['可用现金',fc(v.amount,v.currency,2)]);for(const interest of interestRows)items.push(['未到账应计利息',fc(interest.valuation.amount,interest.valuation.currency,2)],['利息核对日期',interest.product.updatedAt||'未登记']);items.push(['说明','应计利息不属于可用现金，已计入总资产。到账时同步结清应收，避免重复计入。']);}
 const button=(text,fn,cls='btn btn-ghost')=>{const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=text;b.addEventListener('click',fn);return b;};
 overlay.innerHTML='<div class="modal holding-details-modal"><div class="modal-hd"><h2 id="holding-details-title">'+escOvHtml(p.name||p.ticker||'资产详情')+'</h2></div><div class="holding-details-body">'+(v.complete?threeCurrencyHtml(v.cny):'<p>估值不完整：'+escOvHtml(v.reason)+'</p>')+'<dl>'+items.map(([label,value])=>'<div><dt>'+escOvHtml(label)+'</dt><dd>'+escOvHtml(String(value))+'</dd></div>').join('')+'</dl>'+(p.type==='stock_us'?'<h3>行情详情</h3>'+stockSessionHtml(p):'')+(manual?'<p class="privacy-note">此余额替代同账户旧的美元现金项目，资产合计只计一次。</p>':'')+'</div><div class="modal-foot" id="holding-details-actions"></div></div>';
 const actions=overlay.querySelector('#holding-details-actions');actions.append(button('关闭',closeHoldingDetails),button(manual?'编辑现金':'编辑资料',()=>{closeHoldingDetails();if(manual)openCashMovement(ref);else editProduct(p.id);},'btn btn-primary'));if(!manual&&p.id!==undefined)actions.append(button(p.type==='in_transit'?'处理到账':'删除资产',()=>{closeHoldingDetails();if(p.type==='in_transit')LedgerUI.open('receive',p.id);else deleteProduct(p.id);},p.type==='in_transit'?'btn btn-ghost':'btn btn-danger'));
 for(const interest of interestRows)actions.append(button('查看 / 更新应计利息',()=>{closeHoldingDetails();openHoldingDetails(holdingRef(interest));}));
 overlay.classList.add('open');actions.querySelector('button').focus();
}

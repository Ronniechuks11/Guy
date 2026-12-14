/* Tiny, safe markdown renderer for the blog (##, ####, bullets, **bold**, [links](url)). Works in the browser and in Node. */
(function(g){
  function esc(t){return t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}
  function inl(t,contact){
    t=esc(t);
    t=t.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g,function(m,a,u){u=u.replace(/&amp;/g,'&');
      if(u==='https://cheapbacklinks.blog/#contact')return '<a href="'+contact+'">'+a+'</a>';
      return '<a href="'+u.replace(/"/g,'%22')+'" target="_blank" rel="noopener">'+a+'</a>'});
    return t.replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>');
  }
  function mdToHtml(src,contact){
    contact=contact||'/#/contact';var out=[],ul=false;
    src.split('\n').forEach(function(l){var s=l.trim();if(!s)return;
      if(s.indexOf('* ')===0){if(!ul){out.push('<ul>');ul=true}out.push('<li>'+inl(s.slice(2),contact)+'</li>');return}
      if(ul){out.push('</ul>');ul=false}
      if(s.indexOf('#### ')===0)out.push('<h4>'+inl(s.slice(5),contact)+'</h4>');
      else if(s.indexOf('## ')===0)out.push('<h2>'+inl(s.slice(3),contact)+'</h2>');
      else out.push('<p>'+inl(s,contact)+'</p>');});
    if(ul)out.push('</ul>');return out.join('\n');
  }
  g.mdToHtml=mdToHtml;if(typeof module!=='undefined')module.exports=mdToHtml;
})(typeof window!=='undefined'?window:globalThis);

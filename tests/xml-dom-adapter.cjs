// A small DOM adapter for the checked-in fixture and serializer output.
class TestDOMParser {
  parseFromString(text) {
    const stack=[], roots=[];
    const decode=s=>s.replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi,entity=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"}[entity] ?? String.fromCodePoint(entity[2].toLowerCase()==='x'?parseInt(entity.slice(3,-1),16):Number(entity.slice(2,-1)))));
    try {
      for(const token of text.match(/<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[^>]+>|[^<]+/g)||[]){
        if(token.startsWith('<?')||token.startsWith('<!--'))continue;if(token.startsWith('<![CDATA[')){if(stack.length)stack.at(-1).parts.push(token.slice(9,-3));continue}
        if(token.startsWith('</')){const node=stack.pop();if(!node||node.tag!==token.slice(2,-1).trim())throw Error('closing tag');continue}
        if(token.startsWith('<')){
          const match=/^<([^\s/>]+)/.exec(token);if(!match)throw Error('tag');
          const tag=match[1],attributes={};for(const a of token.matchAll(/([^\s=]+)\s*=\s*"([^"]*)"/g))attributes[a[1]]=decode(a[2]);
          const node={tag,localName:tag.split(':').at(-1),namespaceURI:tag.includes(':')?attributes['xmlns:'+tag.split(':')[0]]:attributes.xmlns,attributes,children:[],parts:[],getAttribute(name){return Object.hasOwn(this.attributes,name)?this.attributes[name]:null},get textContent(){return this.parts.map(p=>typeof p==='string'?p:p.textContent).join('')}};
          if(stack.length){stack.at(-1).children.push(node);stack.at(-1).parts.push(node)}else roots.push(node);
          if(!token.endsWith('/>'))stack.push(node);
        }else if(stack.length)stack.at(-1).parts.push(decode(token));
      }
      if(stack.length||roots.length!==1)throw Error('root');
      return {documentElement:roots[0],getElementsByTagName:()=>[]};
    }catch{return {documentElement:null,getElementsByTagName:()=>[{}]}}
  }
}
module.exports = TestDOMParser;

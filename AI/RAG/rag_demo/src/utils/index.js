import ollama from 'ollama';
//工具函数 （辅助函数）

//对文本进行切割
function splitText(text,chunkSize=300,overlap=50) {
    let strat=0;
    let stop=chunkSize;
    const chunk=[]
  while(strat<text.length){
    chunk.push(text.slice(strat,stop))
    strat=stop-overlap;
    stop=strat+chunkSize;
  }
  return chunk;
}

function getEmbedding(text) {
  return ollama.embeddings({
    model:'nomic-embed-text',
    prompt:text
  })
}

export async function getEmbeddings(text) {
  //对文本进行切割
  const chunks=splitText(text);//['xxx','yyy','zzz']
  const embeddings=await Promise.all(
    chunks.map(chunk=>getEmbedding(chunk))
  )
  return embeddings.map((embedding,index)=>({
    vector:embedding.embedding,
    metadata:{text:chunks[index]}
  }))
}

export async function getVector(text) {
  return (await getEmbedding(text)).embedding;
}
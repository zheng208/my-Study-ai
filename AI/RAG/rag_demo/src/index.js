import {getEmbeddings,getVector} from './utils/index.js';
import {fileURLToPath} from 'url';
import path from 'path';
import {LocalIndex} from 'vectra';
//构建向量数据库
//往向量数据库中插入向量
export class SimpleRAG{
    db=undefined //向量数据库
    indexPath='' //向量数据库索引路径
    constructor(indexPath='.vectra'){
        //fileURLToPath(import.meta.url) 拿到当前文件的绝对路径
        //path.join() 拼接路径
        //.. 表示上一级目录
        //indexPath 指向向量数据库索引的路径
        //最终得到的路径是当前文件所在目录的上一级目录的 indexPath 路径
        this.indexPath=path.join(fileURLToPath(import.meta.url),'..',indexPath);
    }
    //初始化向量数据库
    async initialize(){
        const index=new LocalIndex(this.indexPath);
        if(! (await index.isIndexCreated())){//当前索引地址上还没创建出来库
            await index.createIndex();
        }
        this.db=index;
    }
    async add(text){
        const embeddings=await getEmbeddings(text);
        const res=[]
        for(const embedding of embeddings){
            res.push(await this.db.insertItem(embedding));
        }
        return res.map((item)=>({id:item.id}));
    }
    async del(items){
        if(! Array.isArray(items)) items=[items];
        const res=[]
        for(const item of items){
            await this.db.removeItem(item.id);
            res.push(item.id);
        }
        return res;
    }
    async query(text,topK=5){
        const vector=await getVector(text);
        const result=await this.db.queryItems(vector,text,topK);//做向量相似度查找
        return result.map(({item,score})=>({
            text:item.metadata.text,
            similarity:score,
            query:text,
            id:item.id,
        }));
    }
}


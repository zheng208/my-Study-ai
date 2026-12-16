import { SimpleRAG } from '../src/index.js'

async function main() {
  const rag = new SimpleRAG()
  await rag.initialize()
//    const inserted1 = await rag.add('生姜是一种调味菜，腐烂的生姜不能吃，因为有黄樟素')
//    const inserted2 = await rag.add('花生是一种坚果，发霉的花生不能吃，因为有黄曲霉毒素')
//    const inserted3 = await rag.add('甘蔗是一种水果，红心的甘蔗不能吃，因为有节菱孢霉菌毒素')
//    const inserted4 = await rag.add('木耳是一种菌类，泡发太久的木耳不能吃，因为有米酵菌酸')
//    const inserted5 = await rag.add('四季豆是一种蔬菜，没煮熟的四季豆不能吃，因为有皂苷和植物血凝素')
//    const inserted6 = await rag.add('豆浆是一种饮品，没煮透的豆浆不能喝，因为有皂苷等抗营养因子')
//    const inserted7 = await rag.add('银杏是一种坚果，生银杏不能多吃，因为有银杏酸和银杏毒素')
//    const inserted8 = await rag.add('苦杏仁是一种坚果，生苦杏仁不能吃，因为有苦杏仁苷')
//    const inserted9 = await rag.add('青番茄是一种蔬菜，未成熟的青番茄不能多吃，因为有龙葵碱')
//    const inserted10 = await rag.add('土豆是一种青菜，发芽的土豆不能吃，因为有黄曲霉毒素')
  const res = await rag.query('发芽的土豆能吃吗？')
  console.log(res)
}

main()

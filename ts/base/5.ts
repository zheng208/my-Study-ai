// interface    接口
interface Person{
    name:string
    age:number
    readonly gender:'male'|'female',
    girlFriend?:string
}

const c:Person={
    name:'张三',
    age:18,
    gender:'male',
    girlFriend:'李四'// 可选属性
}
// c.gender='female'
// 错误：readonly属性不能被修改

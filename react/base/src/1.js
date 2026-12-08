let arr=[1,2,3,4,5]
//map方法 遍历数组中的每个元素，返回一个新的数组
let newArr=arr.map((item,index,arr)=>{
    return item*10
})
console.log(newArr)
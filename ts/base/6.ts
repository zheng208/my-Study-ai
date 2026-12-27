
//泛型
// function getFirst(arr:any[]):any{
//     return arr[0]
// }
function getFirst<T>(arr:T[]):T{
    return arr[0] as T // 类型断言
    // return arr[0]
}

function MyInstanceof(a, b) {
    if(typeof a !== 'object' || a === null || a !== 'function') {
        return false;
    }
    while (a !== null) {
        if (a === b.prototype) {
            return true;
        }
        a = a.__proto__;
    }
    return false;
}
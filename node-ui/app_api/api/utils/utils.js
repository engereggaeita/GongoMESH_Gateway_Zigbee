function decimalToHex(d, padding) {
    var hex = Number(d).toString(16);
    padding = typeof(padding) === "undefined" || padding === null ? padding = 2 : padding;

    while (hex.length < padding) {
        hex = "0" + hex;
    }

    return hex;
}

function byteArrayToHexString(a) {
    var s = '';
    for (var i = 0; i < a.length; i++) {
        s += decimalToHex(a[i]);
    }
    return s;
}

function getTimestamp() {
    var d = new Date();
    var datestring = ("0" + d.getDate()).slice(-2) + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" +
        d.getFullYear() + " " + ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
    return datestring;
}

function retornarDevice(key, array) {
    var device = {};
    if (array.length > 0) {
        array.forEach(function(element) { if (element.endereco64 == key) { device = element; return; } }, this);
    }
    return device;
}

function miliseconds(hrs, min, sec) {
    return ((hrs * 60 * 60 + min * 60 + sec) * 1000);
}

module.exports.byteArrayToHexString = byteArrayToHexString;
module.exports.getTimestamp = getTimestamp;
module.exports.retornarDevice = retornarDevice;
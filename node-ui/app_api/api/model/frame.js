const C = require('../../zigbee/constants');

module.exports = Frame;

function Frame(_frameData) {
    var self = this;

    this.fields = {
        id: 0,
        type: any,
        destination64: C.UNKNOWN_64,
        destination16: C.UNKNOWN_16,
        remote64: C.UNKNOWN_64,
        remote16: C.UNKNOWN_16,
        sender64: C.UNKNOWN_64,
        sender16: C.UNKNOWN_16,
        command: any,
        commandParameter: any,
        commandStatus: any,
        commandData: any,
        remoteCommandOptions: any
    }
}
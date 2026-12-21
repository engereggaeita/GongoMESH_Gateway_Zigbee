var util = require('util');
var sqlite = require('sqlite-sync');
sqlite.connect(':memory:');

function createDB() {
    sqlite.run("CREATE TABLE if not exists frame (id INTEGER PRIMARY KEY AUTOINCREMENT, endereco64 TEXT, endereco16 TEXT, ni TEXT, device_type INT, device_type_text TEXT);");
}

function dropDB() {
    sqlite.run('DROP TABLE frame');
}

function saveFrame(frame) {
    var rowId = sqlite.insert('frame', { endereco64: frame.endereco64, endereco16: frame.endereco16, ni: frame.ni, device_type: frame.device_type, device_type_text: frame.device_type_text });
    console.log("#>> Frame garavado com sucesso: " + rowId);
}

function updateFrame(frame) {
    var rowId = sqlite.update('frame', { endereco16: frame.endereco16, ni: frame.ni, device_type: frame.device_type, device_type_text: frame.device_type_text }, { endereco64: frame.endereco64 });
    console.log("#>> Frame atualizado com sucesso...");
}

function getFrame(endereco64) {
    console.log("64: " + endereco64);
    var frames = [];
    var rows = sqlite.run("SELECT * FROM frame WHERE endereco64 = ? ", [endereco64]);
    console.log('ROWs::: ' + util.inspect(rows));
    if (rows != undefined && rows.length > 0) {
        rows.forEach(function(row) {
            var frame = { id: '', ni: '', my: '', endereco64: '', endereco16: '', device_type: -1, device_type_text: '' };
            frame.id = row.id;
            frame.ni = row.ni;
            frame.my = row.endereco16;
            frame.endereco64 = row.endereco64;
            frame.endereco16 = row.endereco16;
            frame.device_type = row.device_type;
            frame.device_type_text = row.device_type_text;
            frames.push(frame);
        }, this);
    }
}

module.exports.createDB = createDB;
module.exports.dropDB = dropDB;
module.exports.saveFrame = saveFrame;
module.exports.updateFrame = updateFrame;
module.exports.getFrame = getFrame;
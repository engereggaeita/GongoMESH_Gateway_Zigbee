const levelup = require('levelup');

var db = levelup('./db_api', { valueEncoding: 'json' });

function saveFrame(key, value) {
    db.put(key, value, function(err) {
        if (err) { return console.log('#>> Erro ao salvar os dados do frame.'); }
        console.log('#>> Dados salvos com sucesso. Chave: ' + key);
    });
}

function getFrame(key, callback) {
    var valor = null;
    db.get(key, function(err, value) {
        //if (err) { return console.log('#>> Nao foi localizado nenhum frame para a chave: ' + key); }
        valor = value;
    });
    setTimeout(function() { callback(valor); }, 200);
}

function removeFrame(key) {
    db.del(key, function(err) {
        if (err) { return console.log('#>> Nao foi possivel excluir o frame: ' + key + ' do database.'); }
    });
}
module.exports.saveFrame = saveFrame;
module.exports.removeFrame = removeFrame;
module.exports.getFrame = getFrame;
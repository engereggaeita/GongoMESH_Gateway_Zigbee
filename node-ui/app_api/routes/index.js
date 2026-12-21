var express = require('express');
var router = express.Router();
var portas = [];

var carregarPortas = function(portas) {
    portas = portas;
    console.log('portas: ' + portas);
}

router.use(function timeLog(req, res, next) {
    next();
});

router.get('/portas', function(req, res) {
    res.json({ 'portas': portas });
});

module.exports.carregarPortas = carregarPortas;
module.exports.router = router;
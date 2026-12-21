/*
 * EngeBOT - zibee-api
 * https://www.engebot.com/zibee-api
 *
 * Copyright (c) 2017 Wenderson Ferreira
 * Licensed for EngeBOT.
 * Description: Arquivo responsavel por levantar o servico do Node.js para executar a API atraves do Express.js
 */

//Base initialization for API
'use strict';

var figlet = require('figlet');
var express = require('express');
var bodyParser = require('body-parser');
const _zigbee = require('./app_api/api/ZigBee.js');
var zigbee = new _zigbee.ZigBee();

const app = express();
app.set('json spaces', 4);

/**
 * Configuracao da variavel 'app' para usar o 'bodyParser()'
 * para permitir retorno de dados a partir de um POST
 * 
 */
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());
app.use(express.static('public'));

const PORTA = process.env.PORT || 3000;
const HOST = process.env.HOST || "localhost";

//Rotas da API
//================================================================================================================
/*
 * TODO - Definir as rotas aqui! 
 */
var router = express.Router();
router.use(function timeLog(req, res, next) {
    res.header("Access-Control-Allow-Origin", "*");
    res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept");
    next();
});
router.get('/', function(req, res) {
    res.sendFile(__dirname + '/public/index.html');
});
router.get('/portas', function(req, res) {
    zigbee.carregarPortas(function(ports) { res.json({ portas: ports }); });
});

app.set("port", PORTA);
app.set("host", HOST);

app.use('/', router);

/* Todas as rotas serao prefixadas com '/zigbee-api' */
//app.listen(PORTA);

var httpServer = require('http').createServer(app);
httpServer.listen(PORTA);
zigbee.iniciarServico(httpServer, true, function() {
    console.log('#>> Inicializando API...');
});

figlet('XBee - EngeBOT', 'Standard', function(err, data) {
    if (err) {
        console.log('Erro no carregamento do log...');
        console.dir(err);
        return;
    }
    console.log(data);
});
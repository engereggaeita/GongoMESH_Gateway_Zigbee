/*
 * EngeBOT - zibee-api
 * https://www.engebot.com/zibee-api
 *
 * Copyright (c) 2017 Wenderson Ferreira
 * Licensed for EngeBOT.
 * Description: Classe Proxy que encapsula as comunicacoes com a API ZigBee.
 */
'use strict';

module.exports.ZigBee = ZigBee;

const events = require('events');
const util = require('util');
const SerialPort = require('serialport');
const utils = require('./utils/utils');
const mail = require('./utils/mail');
const db_api = require('./database/db_api');
const zigbee_api = require('../zigbee/zigbee-api');
const socketio = require('socket.io');
const C = zigbee_api.constants;

var socketList = [];

var _opcoes = {
    raw_frames: false,
    api_mode: 1,
    module: 'Any',
    convert_adc: true,
    vref_adc: 1200
}

function ZigBee(opcoes) {
    var self = this;
    opcoes = opcoes || {};
    opcoes.__proto__ = _opcoes;
    this.opcoes = opcoes;

    var _serialPort = null;
    var _serialPorts = [];
    var _socketServer;
    var _dadosDeEnvio = '';

    var zigbeeAPI = new zigbee_api.ZigBeeAPI(opcoes);

    ZigBee.prototype.carregarPortas = function(callback) {
        var portas = [];
        SerialPort.list(function(err, ports) {
            ports.forEach(function(port) { portas.push(port.comName); });
            console.log('Portas seriais: ' + portas);
        });
        setTimeout(function() { callback(portas); }, 200);
    }

    ZigBee.prototype.iniciarServico = function(httpServer, debug, callback) {
        _socketServer = socketio.listen(httpServer);
        if (debug == false) {
            _socketServer.set('log level', 1); //socket IO debug off
        }
        _socketServer.sockets.on('connection', function(socket) {
            console.log('#>> [Socket] --> Listener ativo...');

            socket.on('conectar', function(dados) {
                var porta = dados.porta;
                var baudrate = parseInt(dados.baudrate);
                serialListener(porta, baudrate, socket);
            });

            socket.on('disconnect', function() {
                closeSerial(function() {
                    _socketServer.emit('closePort');
                });
                console.log('#>> Desconectado...');
            });

            socket.on('atCommand', function(dados) {
                var datestring = utils.getTimestamp();
                var comando = dados.comando;
                var frame_obj = {};
                if (comando == 'ATND') {
                    frame_obj = {
                        type: C.FRAME_TYPE.AT_COMMAND,
                        command: 'ND',
                        commandParameter: []
                    }
                }
                var frame = zigbeeAPI.buildFrame(frame_obj);
                if (frame != null) {
                    _serialPort.write(frame);
                    console.log("#>> Frame Xbee: " + util.inspect(frame));
                    var packet = '<span style="color: #22A7F0;">[' + datestring + '] #Frame enviando: Hexa: [ 7E 00 04 08 01 4E 44 64 ]</span>';
                    socket.emit('update', { frame: packet, tpEvento: '1' });
                }
            });

            socket.on('remote_at_command_req', function(dados) {
                var datestring = utils.getTimestamp();
                var _destination64 = dados.destination64;
                var _command = dados.command;
                var _parameter = dados.parameter;
                var frame_obj = {
                    type: C.FRAME_TYPE.REMOTE_AT_COMMAND_REQUEST,
                    destination64: _destination64,
                    command: _command,
                    commandParameter: _parameter
                }
                var frame = zigbeeAPI.buildFrame(frame_obj);
                if (frame != null) {
                    _serialPort.write(frame);
                    console.log("#>> Frame Xbee: " + util.inspect(frame));
                    var packet = '<span style="color: #22A7F0;">[' + datestring + '] #Frame enviando: Hexa: [ ' + frame.toString('hex').toUpperCase() + ' ]</span>';
                    socket.emit('update', { frame: packet, tpEvento: '1' });
                }
            });
        });
        if (callback) {
            setTimeout(function() { callback(); }, 200);
        }
    }

    //Listen da porta serial para a comunicacao com o WebSocket
    function serialListener(porta, baudrate, socket) {
        var options = {
            baudrate: baudrate,
            dataBits: 8,
            parity: 'none',
            stopBits: 1,
            flowControl: false,
            autoOpen: false,
            parser: zigbeeAPI.rawParser()
        }

        if (_serialPort == null) {
            openSerial(porta, options, false, socket, function() {});
        } else {
            closeSerial(function() { console.log('Fechando a serial...'); });
            openSerial(porta, options, true, socket, function() {});
        }

    }

    //Abre a porta serial e cria um listener para receber os dados
    function openSerial(porta, options, isNew, socket, callback) {
        var packet = null;
        if (isNew) {
            _serialPort = null;
        }
        _serialPort = new SerialPort(porta, options);
        _serialPort.open(function(err) {
            if (err) {
                console.log('#>> Erro ao abrir a porta serial.' + err);
            }
        });

        _serialPort.on('open', function() {
            console.log('#>> Open serial comunication');

            //Listener para Xbee ZigBee
            zigbeeAPI.on("frame_object", function(frame) {
                processarFrame(socket, frame);
            });

        });
        _serialPort.on('close', function() { console.log('Fechando a serial...'); });
        setTimeout(function() { callback(); }, 200);
    }

    function processarFrame(socket, frame) {
        var packet = null;
        if (frame != null) {
            var datestring = utils.getTimestamp();
            console.log("Frame Type: " + frame.type);
            console.log("Frame Xbee: " + util.inspect(frame));
            packet = '<span style="color: #F89406;">[' + datestring + '] #Frame recebido: ' + JSON.stringify(frame) + '</span>';
            socket.emit('update', { frame: packet, tpEvento: '2' });
            if (frame.type == 136 && frame.command == 'ND' && frame.nodeIdentification != undefined) {
                var rowTable = {
                    ni: '',
                    my: '',
                    endereco64: '',
                    endereco16: '',
                    device_type: -1,
                    device_type_text: '',
                    parent: ''
                };
                rowTable.ni = frame.nodeIdentification.nodeIdentifier != undefined ? frame.nodeIdentification.nodeIdentifier : '';
                rowTable.my = frame.nodeIdentification.remote16 != undefined ? frame.nodeIdentification.remote16 : '';
                rowTable.endereco64 = frame.nodeIdentification.remote64 != undefined ? frame.nodeIdentification.remote64 : '';
                rowTable.endereco16 = frame.nodeIdentification.remote16 != undefined ? frame.nodeIdentification.remote16 : '';
                rowTable.parent = frame.nodeIdentification.remoteParent16 != undefined ? frame.nodeIdentification.remoteParent16 : '';

                if (frame.nodeIdentification.deviceType != undefined) {
                    rowTable.device_type = frame.nodeIdentification.deviceType;
                    if (frame.nodeIdentification.deviceType == 0) {
                        rowTable.device_type_text = 'Coordenador';
                    }
                    if (frame.nodeIdentification.deviceType == 1) {
                        rowTable.device_type_text = 'Roteador';
                    }
                    if (frame.nodeIdentification.deviceType == 2) {
                        rowTable.device_type_text = 'End Device';
                    }
                }
                db_api.getFrame('device_' + rowTable.endereco64, function(frameData) {
                    if (frameData != null) {
                        db_api.removeFrame('device_' + rowTable.endereco64);
                        db_api.saveFrame('device_' + rowTable.endereco64, rowTable);
                    } else {
                        db_api.saveFrame('device_' + rowTable.endereco64, rowTable);
                    }
                    socket.emit('updateTable', { row: rowTable });
                });
            }

            if (frame.type == 146) {
                var frameJson = { ni: '', endereco64: '', endereco16: '', digitalPorts: {}, analogPorts: {}, sensorValues: {}, numSamples: 0 };

                frameJson.endereco64 = frame.remote64 != undefined ? frame.remote64 : '';
                frameJson.endereco16 = frame.remote16 != undefined ? frame.remote16 : '';
                frameJson.numSamples = frame.numSamples;
                if (frame.digitalSamples != undefined) {
                    console.log("#>> Fazendo leitura de portas digitais...");
                    frameJson.digitalPorts = frame.digitalSamples;
                    console.log("#>> Portas Digitais: " + util.inspect(frameJson.digitalPorts));
                }
                if (frame.analogSamples != undefined) {
                    console.log("#>> Fazendo leitura de portas analogicas...");
                    frameJson.analogPorts = frame.analogSamples;
                    console.log("#>> Portas Analogicas: " + util.inspect(frameJson.analogPorts));
                }
                if (frame.sensorValues != undefined) {
                    frameJson.sensorValues = frame.sensorValues;
                }

                db_api.getFrame('device_' + frameJson.endereco64, function(frameData) {
                    if (frameData != null) {
                        frameJson.ni = frameData.ni;
                        socket.emit('updateSamples', { frame: frameJson });
                        console.log('#>> Preparando envio de email...');
                        var controles = '';
                        var controle = '';
                        if (frameJson.digitalPorts.DIO4 != undefined) {
                            controle = controle.concat('<li>Botão 1 (DIO4) ' + C.STATUS_BUTTON[frameJson.digitalPorts.DIO4] + ' </li>');
                        }
                        if (frameJson.digitalPorts.DIO6 != undefined) {
                            controle = controle.concat('<li>Botão 2 (DIO6) ' + C.STATUS_BUTTON[frameJson.digitalPorts.DIO6] + ' </li>');
                        }
                        if (frameJson.endereco64 == '0013a200408c7028') {
                            mail.enviar(frameJson.ni, controle);
                        }
                    }
                });
            }
            if (frame.type == 145) {
                //########### LENDO FRAME COM PORTAS ANALOGICAS ATIVADAS ####
                var frameJson = { ni: '', endereco64: '', endereco16: '', digitalPorts: {}, analogPorts: {}, sensorValues: {}, numSamples: 0 };

                frameJson.endereco64 = frame.remote64 != undefined ? frame.remote64 : '';
                frameJson.endereco16 = frame.remote16 != undefined ? frame.remote16 : '';
                frameJson.numSamples = frame.numSamples;
                if (frame.digitalSamples != undefined) {
                    console.log("#>> Fazendo leitura de portas digitais...");
                    frameJson.digitalPorts = frame.digitalSamples;
                    console.log("#>> Portas Digitais: " + util.inspect(frameJson.digitalPorts));
                }
                if (frame.analogSamples != undefined) {
                    console.log("#>> Fazendo leitura de portas analogicas...");
                    frameJson.analogPorts = frame.analogSamples;
                    console.log("#>> Portas Analogicas: " + util.inspect(frameJson.analogPorts));
                }
                if (frame.sensorValues != undefined) {
                    frameJson.sensorValues = frame.sensorValues;
                }
                db_api.getFrame('device_' + frameJson.endereco64, function(frameData) {
                    if (frameData != null) {
                        frameJson.ni = frameData.ni;
                    }
                    socket.emit('updateAnalogSamples', { frame: frameJson });
                    var controles = '';
                    var controle = '';
                    if (frameJson.digitalPorts.DIO11 != undefined && frameJson.digitalPorts.DIO11 == 0) {
                        controle = controle.concat('<li>Botão (DIO11) ' + C.STATUS_BUTTON[frameJson.digitalPorts.DIO11] + ' </li>');
                    }
                    if (frameJson.digitalPorts.DIO10 != undefined && frameJson.digitalPorts.DIO10 == 0) {
                        controle = controle.concat('<li>Botão (DIO10) ' + C.STATUS_BUTTON[frameJson.digitalPorts.DIO10] + ' </li>');
                    }
                    if (frameJson.digitalPorts.DIO4 != undefined && frameJson.digitalPorts.DIO4 == 0) {
                        controle = controle.concat('<li>Botão (DIO4) ' + C.STATUS_BUTTON[frameJson.digitalPorts.DIO4] + ' </li>');
                    }
                    if (frameJson.digitalPorts.DIO7 != undefined && frameJson.digitalPorts.DIO7 == 0) {
                        controle = controle.concat('<li>Botão (DIO7) ' + C.STATUS_BUTTON[frameJson.digitalPorts.DIO7] + ' </li>');
                    }
                    if (frameJson.endereco64 == '0013a200408c7028') {
                        console.log('#>> Preparando envio de email...');
                        mail.enviar(frameJson.ni, controle);
                    }
                });
            }
        }
    }

    function closeSerial(callback) {
        if (_serialPort != null) {
            _serialPort.close(function(err) {
                if (err) {
                    callback(err);
                } else {
                    if (callback) {
                        setTimeout(function() { callback(); }, 200);
                    }
                }
            });
        }
    }
}
ZigBee.prototype.__proto__ = events.EventEmitter.prototype;
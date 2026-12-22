



(function() {
    'use strict';

    angular.module('api.home').controller('DashboardController', DashboardController);


    /** @ngInject */
    function DashboardController($scope, $http, $mdSidenav, DashboarService) {

        var vm = this;

        //INICIALIZACAO DE VARIAVEIS
        $scope.portas = [];
        $scope.porta = null;
        $scope.baudrates = ['9600', '14400', '19200', '38400', '56000', '57600', '115200'];
        $scope.baudrate = null;
        $scope.bitsDados = [5, 6, 7, 8];
        $scope.bitDados = null;
        $scope.paridades = ['Nenhum', 'Mesmo', 'Marca', 'Estranho', 'Espaço'];
        $scope.paridade = null;
        $scope.bitsParada = [1, 2];
        $scope.bitParada = null;
        $scope.bytesRecebidos = '';

        $scope.conectar = false;
        $scope.messageConnect = 'Desconectado';

        $scope.comandos = [
            { valor: 1, descricao: 'Localizar dispositivos' }
        ];
        $scope.comando = null;
        $scope.statusLed = 'assets/images/led_off.svg';

        $scope.tempoIR = [0, 1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32,
            33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60
        ];
        $scope.tempo = null;
        $scope.undTempo = null;

        $scope.potenciometro1 = null;
        $scope.potenciometro2 = null;

        /**
         * Tabela com Dispositivos
         */
        $scope.gridOptions = {
            enableRowSelection: true,
            enableSelectAll: true,
            selectionRowHeaderWidth: 35
        };
        $scope.gridOptions.columnDefs = [
            { name: 'ni', displayName: 'Nome', width: 200 },
            { name: 'my', displayName: 'MY', width: 150 },
            { name: 'endereco64', displayName: 'Endereço 64-bits', width: 250 },
            { name: 'device_type_text', displayName: 'Tipo', width: 100 },
            { name: 'parent', displayName: 'Parente', width: 150 }
        ];

        $scope.rowTable = [];
        $scope.gridOptions.data = $scope.rowTable;

        $scope.device = '';
        $scope.pin1 = false;
        $scope.pin2 = false;
        $scope.pin3 = false;
        $scope.pin4 = false;


        //PushButtons
        $scope.digitalSamples = [];
        $scope.analogSamples = { pot1: 0, pot2: 0, umidade: 0, luminosidade: 0, temperatura: 0 };

        // toggle side-nav menu from button and browser resize
        $scope.toggleSidenav = function(menuId) {
            $mdSidenav(menuId).toggle();
        };

        $scope.refreshPorts = function() {
            DashboarService.getPortas().then(function(dataResponse) {
                var data = angular.fromJson(dataResponse.data);
                if (data != undefined && data != null) {
                    if (data.portas != undefined && data.portas != null) {
                        $scope.portas = data.portas;
                    }
                }
            });
        };

        var montarRedeZigBee = function() {
            var nodes = null;
            var edges = null;
            var network = null;

            var DIR = '/assets/images/';
            var EDGE_LENGTH_MAIN = 150;
            var EDGE_LENGTH_SUB = 50;

            // Create a data table with nodes.
            nodes = [];

            // Create a data table with links.
            edges = [];

            nodes.push({ id: 1, label: 'Coordenador', image: DIR + 'xbee-3.png', shape: 'image' });
            nodes.push({ id: 2, label: 'Coordenador', image: DIR + 'xbee-3.png', shape: 'image' });
            nodes.push({ id: 3, label: 'Router', image: DIR + 'xbee-4.png', shape: 'image' });
            edges.push({ from: 1, to: 2, length: EDGE_LENGTH_MAIN });
            edges.push({ from: 1, to: 3, length: EDGE_LENGTH_MAIN });

            for (var i = 4; i <= 7; i++) {
                nodes.push({ id: i, label: 'End Device', image: DIR + 'xbee-2.png', shape: 'image' });
                edges.push({ from: 2, to: i, length: EDGE_LENGTH_SUB });
            }

            nodes.push({ id: 101, label: 'End Device', image: DIR + 'xbee-1.png', shape: 'image' });
            edges.push({ from: 2, to: 101, length: EDGE_LENGTH_SUB });

            nodes.push({ id: 102, label: 'End Device', image: DIR + 'xbee-2.png', shape: 'image' });
            edges.push({ from: 3, to: 102, length: EDGE_LENGTH_SUB });

            nodes.push({ id: 103, label: 'End Device', image: DIR + 'xbee-2.png', shape: 'image' });
            edges.push({ from: 1, to: 103, length: EDGE_LENGTH_SUB });

            nodes.push({ id: 104, label: 'End Device', image: DIR + 'xbee-1.png', shape: 'image' });
            edges.push({ from: 1, to: 104, length: EDGE_LENGTH_SUB });

            for (var i = 200; i <= 201; i++) {
                nodes.push({ id: i, label: 'End Device', image: DIR + 'xbee-2.png', shape: 'image' });
                edges.push({ from: 3, to: i, length: EDGE_LENGTH_SUB });
            }

            // create a network
            var container = document.getElementById('zigbee-network');
            var data = {
                nodes: nodes,
                edges: edges
            };
            var options = {
                layout: {
                    randomSeed: 1,
                    improvedLayout: true,
                    hierarchical: {
                        enabled: false,
                        levelSeparation: 150,
                        nodeSpacing: 100,
                        treeSpacing: 200,
                        blockShifting: true,
                        edgeMinimization: true,
                        parentCentralization: true,
                        direction: 'UD', // UD, DU, LR, RL
                        sortMethod: 'hubsize' // hubsize, directed
                    }
                }
            }
            network = new vis.Network(container, data, options);
        }
        $scope.valor = 70;

        /*
         * ##########################    INICIALIZAR  ###################################
         */
        $scope.inicializar = function() {
            $scope.refreshPorts();
            if (sessionStorage.getItem('token') == null) {
                window.location.replace('/login.html');
            }
            montarRedeZigBee();
        };
        $scope.inicializar();

        $scope.changeConnect = function(isConnect) {
            if (isConnect == true) {
                if ($scope.porta != null && $scope.baudrate != null) {
                    $scope.socket = io.connect();
                    $scope.bytesRecebidos = '';

                    $scope.socket.on('update', function(dados) {
                        $scope.$apply(function() {
                            $scope.bytesRecebidos += dados.frame + "<br><br>";
                            var terminal = angular.element(document.querySelector('#terminal'));
                            terminal.html($scope.bytesRecebidos);
                            var elem = document.getElementById('terminal');
                            elem.scrollTop = elem.scrollHeight;
                        });
                    });

                    $scope.socket.on('updateTable', function(dados) {
                        $scope.$apply(function() {
                            var row = dados.row;
                            var achou = false;
                            for (var i = 0; i < $scope.rowTable.length; i++) {
                                if ($scope.rowTable[i].endereco64 == row.endereco64) { $scope.rowTable[i] = row; achou = true; break; }
                            }
                            if (!achou) { $scope.rowTable.push(row); }
                            //sessionStorage.setItem('devices', $scope.rowTable);
                        });
                    });

                    $scope.socket.on('updateSamples', function(dados) {
                        $scope.$apply(function() {
                            var digitalSample = { device: dados.frame.ni, endereco64: dados.frame.endereco64, digitalPorts: dados.frame.digitalPorts }
                            console.log(digitalSample);
                            if (digitalSample.endereco64 == '0013a200408c7028') {
                                if (digitalSample.digitalPorts.DIO11 == 1 &
                                    digitalSample.digitalPorts.DIO10 == 1 &
                                    digitalSample.digitalPorts.DIO4 == 1 &
                                    digitalSample.digitalPorts.DIO7 == 1) {
                                    console.log("botoes desligados...");
                                } else {
                                    $scope.digitalSamples.push(digitalSample);
                                }
                            }
                            // Leitura de dados dos sensores
                            var sensores = dados.frame.sensorValues;
                            $scope.analogSamples.pot1 = sensores.AD0;
                            $scope.analogSamples.luminosidade = sensores.light;
                            $scope.analogSamples.temperatura = sensores.temperature;
                            $scope.analogSamples.pot2 = sensores.AD3;
                            $scope.analogSamples.umidade = sensores.relativeHumidity;
                        });
                    });
                    $scope.socket.on('updateAnalogSamples', function(dados) {
                        $scope.$apply(function() {
                            var frame = dados.frame;
                            if (frame != null) {
                                var digitalSample = { device: frame.ni, endereco64: frame.endereco64, digitalPorts: frame.digitalPorts }
                                console.log(digitalSample);
                                if (digitalSample.endereco64 == '0013a200408c7028') {
                                    if (digitalSample.digitalPorts.DIO11 == 1 &
                                        digitalSample.digitalPorts.DIO10 == 1 &
                                        digitalSample.digitalPorts.DIO4 == 1 &
                                        digitalSample.digitalPorts.DIO7 == 1) {
                                        console.log("botoes desligados...");
                                    } else {
                                        $scope.digitalSamples.push(digitalSample);
                                    }
                                }
                                // Leitura de dados dos sensores
                                $scope.analogSamples.pot1 = frame.sensorValues.AD0;
                                $scope.analogSamples.luminosidade = frame.sensorValues.light;
                                $scope.analogSamples.temperatura = frame.sensorValues.temperature;
                                $scope.analogSamples.pot2 = frame.sensorValues.AD3;
                                $scope.analogSamples.umidade = frame.sensorValues.relativeHumidity;
                            }
                        });
                    });
                    $scope.socket.emit('conectar', { porta: $scope.porta, baudrate: $scope.baudrate });
                    $scope.messageConnect = 'Conectado';
                } else {
                    alert('Selecione a porta e a velocidade.');
                    $scope.conectar = false;
                }
            } else {
                if ($scope.socket != null) {
                    $scope.socket.disconnect();
                }
                $scope.messageConnect = 'Desconectado';
            }
        };

        $scope.abrirConfiguracao = function() {
            $("#dlgConfiguracao").modal('show');
        };

        $scope.visualizarRedeZigBee = function() {
            $("#dlgRedeZigBee").modal('show');
        };

        $scope.pesquisarNos = function() {
            if (angular.isDefined($scope.socket) && $scope.socket != null) {
                $scope.socket.emit('atCommand', { comando: 'ATND' });
                $scope.rowTable = [];
                $scope.gridOptions.data = $scope.rowTable;
            } else {
                alert("É necessário estar conectado para iniciar a pesquisa.");
            }
        };

        $scope.pesquisarPortas = function() {
            if (angular.isDefined($scope.socket) && $scope.socket != null) {
                $scope.socket.emit('getSerialPorts');
            } else {
                alert("É necessário estar conectado para iniciar a pesquisa.");
            }
        };

        $scope.changeDevice = function(nuDevice) {
            $scope.device = nuDevice;
        };

        $scope.ligarPino = function(isLigado, pino) {
            if ($scope.device != '') {
                var device = $scope.device;
                var comando = '';
                var parametro = [];

                //LED2 PIN 4 - DIO12
                if (pino == 'pin1') {
                    comando = 'D4'
                    if (isLigado) { parametro.push(0x05); } else { parametro.push(0x04); }
                } else if (pino == 'pin2') { //LED4 PIN 12 - DIO7
                    comando = 'D7'
                    if (isLigado) { parametro.push(0x05); } else { parametro.push(0x04); }
                } else if (pino == 'pin3') { //RSSI PIN 6 - DIO10 
                    comando = 'P0'
                    if (isLigado) { parametro.push(0x05); } else { parametro.push(0x04); }
                } else if (pino == 'pin4') { //LED7 PIN 7 - DIO11
                    comando = 'P1'
                    if (isLigado) { parametro.push(0x05); } else { parametro.push(0x04); }
                }
                $scope.socket.emit('remote_at_command_req', { destination64: device, command: comando, parameter: parametro });
                if (isLigado) { $scope.statusLed = 'assets/images/led_on.svg'; } else { $scope.statusLed = 'assets/images/led_off.svg'; }
            } else {
                alert('Selecione o dispositivo remoto.');
                $scope.pin1 = false;
                $scope.pin2 = false;
                $scope.pin3 = false;
                $scope.pin4 = false;
            }
        }

        function retornarDevice(endereco64) {
            var device = {};
            if ($scope.rowTable.length > 0) {
                $scope.rowTable.forEach(function(element) { if (element.endereco64 == endereco64) { device = element; return; } }, this);
            }
            return device;
        }

        $scope.limparTerminal = function() {
            $scope.bytesRecebidos = '';
            var myEl = angular.element(document.querySelector('#terminal'));
            myEl.html('');
        };

        $scope.limparSamples = function() {
            $scope.digitalSamples = [];
        };

        $scope.logout = function() {
            sessionStorage.removeItem('token');
            window.location.replace('login.html');
        };
    }
})();
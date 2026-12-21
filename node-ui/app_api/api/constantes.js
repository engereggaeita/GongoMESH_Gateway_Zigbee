/*
 * EngeBOT - zibee-api
 * https://www.engebot.com/zibee-api
 *
 * Copyright (c) 2017 Wenderson Ferreira
 * Licensed for EngeBOT.
 * Description: Arquivo responsavel por armazenar as contantes publicas da API.
 */
'use strict';

exports = module.exports;

const MODO_OPERACAO = [
    { valor: 0, descricao: 'Modo AT' },
    { valor: 1, descricao: 'Modo API' },
    { valor: 2, descricao: 'Modo API com escaped caracteres' },
    { valor: 3, descricao: 'Desconhecido' }
];

const PROTOCOLOS_XBEE = [
    { valor: 0, descricao: 'ZigBee' },
    { valor: 1, descricao: '802.15.4' },
    { valor: 2, descricao: 'Wi-Fi' },
    { valor: 3, descricao: 'DigiMesh' },
    { valor: 4, descricao: 'XCite' },
    { valor: 5, descricao: 'XTend (Legado)' },
    { valor: 6, descricao: 'XTend (DigiMesh)' },
    { valor: 7, descricao: 'Smart Energy' },
    { valor: 8, descricao: 'Point-to-multipoint' },
    { valor: 9, descricao: 'ZNet 2.5' },
    { valor: 10, descricao: 'XSC' },
    { valor: 11, descricao: 'XLR' },
    { valor: 12, descricao: 'XLR (DigiMesh)' },
    { valor: 13, descricao: 'XBee SX' },
    { valor: 14, descricao: 'Modulo XLR' },
    { valor: 15, descricao: 'Cellular' },
    { valor: 99, descricao: 'Desconhecido' }
];

const API_OUTPUT = [
    { valor: 0x00, descricao: 'Nativo' },
    { valor: 0x01, descricao: 'Explícito' },
    { valor: 0x03, descricao: 'Explícito com ZDO Passthru' },
];

const VERSOES_HARDWARE = [
    { valor: 0x01, descricao: 'X09-009' },
    { valor: 0x02, descricao: 'X09-019' },
    { valor: 0x03, descricao: 'XH9-009' },
    { valor: 0x04, descricao: 'XH9-019' },
    { valor: 0x05, descricao: 'X24-009' },
    { valor: 0x06, descricao: 'X24-019' },
    { valor: 0x07, descricao: 'X09-001' },
    { valor: 0x08, descricao: 'XH9-001' },
    { valor: 0x09, descricao: 'X08-004' },
    { valor: 0x0A, descricao: 'XC09-009' },
    { valor: 0x0B, descricao: 'XC09-038' },
    { valor: 0x0C, descricao: 'X24-038' },
    { valor: 0x0D, descricao: 'X09-009-TX' },
    { valor: 0x0E, descricao: 'X09-019-TX' },
    { valor: 0x0F, descricao: 'XH9-009-TX' },
    { valor: 0x10, descricao: 'XH9-019-TX' },
    { valor: 0x11, descricao: 'X09-001-TX' },
    { valor: 0x12, descricao: 'XH9-001-TX' },
    { valor: 0x13, descricao: 'XT09B-xxx (Versão atenuadora)' },
    { valor: 0x14, descricao: 'XT09-xxx' },
    { valor: 0x15, descricao: 'XC08-009' },
    { valor: 0x16, descricao: 'XC08-038' },
    { valor: 0x17, descricao: 'XB24-Axx-xx' },
    { valor: 0x18, descricao: 'XBP24-Axx-xx' },
    { valor: 0x19, descricao: 'XB24-BxIx-xxx and XB24-Z7xx-xxx' },
    { valor: 0x1A, descricao: 'XBP24-BxIx-xxx and XBP24-Z7xx-xxx' },
    { valor: 0x1B, descricao: 'XBP09-DxIx-xxx Digi Mesh' },
    { valor: 0x1C, descricao: 'XBP09-XCxx-xxx S3 XSC Compatibility' },
    { valor: 0x1D, descricao: 'XBP08-Dxx-xxx 868MHz' },
    { valor: 0x1E, descricao: 'XBP24B: ZB PRO de baixo custo e PLUS S2B' },
    { valor: 0x1F, descricao: 'XB24-WF: 802.11 (Módulo Redpine)' },
    { valor: 0x20, descricao: '??????: Módulo M-BUS feito por Amber' },
    { valor: 0x21, descricao: 'XBP24C: XBee PRO SMT Ember 357 S2C PRO' },
    { valor: 0x22, descricao: 'XB24C: XBee SMT Ember 357 S2C' },
    { valor: 0x23, descricao: 'XSC_GEN3: XBP9 XSC 24 dBm' },
    { valor: 0x24, descricao: 'SDR_868_GEN3: XB8 12 dBm' },
    { valor: 0x25, descricao: 'Abandonado' },
    { valor: 0x26, descricao: '900LP (SMT): 900LP on \'S8 HW\'' },
    { valor: 0x27, descricao: 'WiFi Atheros (TH-DIP) XB2S-WF' },
    { valor: 0x28, descricao: 'WiFi Atheros (SMT) XB2B-WF' },
    { valor: 0x29, descricao: '475LP (SMT): Beta 475MHz' },
    { valor: 0x2A, descricao: 'XBee-Cell (TH): XBee Cellular' },
    { valor: 0x2B, descricao: 'XLR Module' },
    { valor: 0x2C, descricao: 'XB900HP (Nova Zelândia): XB9 NZ HW/SW' },
    { valor: 0x2D, descricao: 'XBP24C (TH-DIP): XBee PRO DIP' },
    { valor: 0x2E, descricao: 'XB24C (TH-DIP): XBee DIP' },
    { valor: 0x2F, descricao: 'XLR Baseboard' },
    { valor: 0x30, descricao: 'XBee PRO SMT' },
    { valor: 0x31, descricao: 'SX PRO' },
    { valor: 0x32, descricao: 'XBP24D: S2D SMT PRO' },
    { valor: 0x33, descricao: 'XB24D: S2D SMT Reg' },
    { valor: 0x34, descricao: 'XBP24D: S2D TH PRO' },
    { valor: 0x35, descricao: 'XB24D: S2D TH Reg' },
    { valor: 0x3E, descricao: 'SX' },
    { valor: 0x3F, descricao: 'XTR' },
    { valor: 0x40, descricao: 'CELLULAR' }
];

const AT_COMMAND = {
    ND: {
        hexa: 0x4E44,
        hexaString: '4E 44',
        descricao: ''
    },
    IR: {
        hexa: 0x4952,
        hexaString: '49 52',
        descricao: ''
    }
}

exports.MODO_OPERACAO = MODO_OPERACAO;
exports.PROTOCOLOS_XBEE = PROTOCOLOS_XBEE;
exports.VERSOES_HARDWARE = VERSOES_HARDWARE;
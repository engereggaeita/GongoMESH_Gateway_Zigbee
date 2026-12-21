const nodemailer = require('nodemailer');

function enviar(dispositivo, controles) {

    if (controles != null && controles != '' && controles != undefined) {

        var transporter = nodemailer.createTransport({
            host: 'smtp.gmail.com',
            port: 465,
            secure: true,
            auth: {
                user: 'engebot.api@gmail.com',
                pass: 'SENHA_REMOVIDA'
            }
        });

        var conteudo = '<h2>Mensagem EngeBOT ZigBee API</h2><p>Dispositivo acionado: ' + dispositivo + '</p><h4>Controles: </h4><ul>' + controles + '</ul>';

        var mailOptions = {
            from: '"EngeBOT" <engebot.api@gmail.com>',
            to: 'engereggae@gmail.com',
            subject: 'EngeBOT - ZigBee API',
            text: 'Transmissão de sinal...',
            html: conteudo
        }

        transporter.sendMail(mailOptions, (error, info) => {
            if (error) {
                return console.log('#>> Erro ao enviar o email.' + error);
            }
            console.log('#>> Mensagem %s enviada: %s', info.messageId, info.response);
        });
    }

}
module.exports.enviar = enviar;

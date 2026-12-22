(function() {
    'use strict';

    angular.module('api.home', []);

    angular.module('EngeBot', [
        'api.home'
    ]);

    angular.module('api.home').controller('AutenticacaoController', AutenticacaoController);

    /** @ngInject */
    function AutenticacaoController($scope) {

        var vm = this;

        $scope.login = '';
        $scope.senha = '';

        /*
         * ##########################    INICIALIZAR  ###################################
         */
        $scope.autenticar = function() {
            if ($scope.login == 'engebot' && $scope.senha == 'engebot') {
                sessionStorage.setItem('token', 'engebot@@2017');
                window.location.replace('/home.html');
            } else {
                alert('Erro na sua Autenticação!');
            }
        };
    }
})();
(function() {
    'use strict';

    angular.module('api.home').service('DashboarService', DashboarService);

    function DashboarService($http) {

        var service = {};

        service.getPortas = function() {
            return $http({
                method: 'GET',
                url: 'http://localhost:3000/portas'
            });
        }
        service.executar = function() {
            return $http({
                method: 'GET',
                url: 'http://localhost/executar'
            });
        }
        return service;
    }

})();
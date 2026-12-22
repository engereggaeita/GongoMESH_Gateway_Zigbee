(function() {
    'use strict';

    angular.module('api.home').service('DashboarService', DashboarService);

    function DashboarService($http) {

        var service = {};

        service.getPortas = function() {
            return $http({
                method: 'GET',
                url: '/portas'
            });
        }
        service.executar = function() {
            return $http({
                method: 'GET',
                url: '/executar'
            });
        }
        return service;
    }

})();
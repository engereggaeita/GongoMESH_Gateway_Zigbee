(function() {
    'use strict';

    angular.module('api.home', [
        'ngMaterial',
        'ui.grid',
        'ui.grid.autoResize',
        'ui.grid.selection',
        'ui.grid.pinning',
        'ui.bootstrap'
    ]);

    angular.module('api.home').config(['$qProvider', '$httpProvider', function($qProvider, $httpProvider) {
        $qProvider.errorOnUnhandledRejections(false);
        $httpProvider.interceptors.push(['$q', function($q) {
            return {
                'request': function(config) {
                    config.headers = config.headers || {};
                    if (sessionStorage.getItem('token') != null) {
                        config.headers['X-Auth-Token'] = sessionStorage.getItem('token');
                    }
                    return config || $q.when(config);
                },
                'responseError': function(response) {
                    if (response.status == 401 || response.status == 403) {
                        window.location.replace('/login.html');
                    }
                    return $q.reject(response);
                }
            };
        }]);
    }]);

    angular.module('EngeBot', [
        'api.home'
    ]);
})();
/**
 * Cookie consent
 *
 * Asks the user which cookies they accept, using CookieConsent 3
 * (https://cookieconsent.orestbida.com/). The categories are `necessary`
 * (the consent cookie itself, always on), `performance` (the app keeps its
 * data in localStorage between visits: see `spacefinder.canUseLocalStorage`,
 * and, with `serviceWorker: true`, copies of its files for using it offline:
 * see offline.mjs)
 * and `analytics` (Google Analytics, when the site has a `google_analytics`
 * ID).
 *
 * The scripts in `_includes/google-analytics.html` have
 * `type="text/plain" data-category="analytics"`, and CookieConsent runs them
 * once that category is accepted. Rejecting analytics later deletes the
 * Google Analytics cookies and reloads the page. A button with
 * `data-cc="show-preferencesModal"` (e.g. on the privacy page) opens the
 * preferences.
 */
import * as CookieConsent from 'vanilla-cookieconsent';
import { spacefinder } from './config.mjs';

spacefinder.canUseLocalStorage = function() {
    return CookieConsent.acceptedCategory( 'performance' );
};

CookieConsent.run({
    categories: {
        necessary: {
            enabled: true,
            readOnly: true
        },
        performance: {},
        analytics: {
            // Rejecting analytics after accepting it deletes the Google Analytics cookies
            // (_ga and _ga_<id>, on this host: see google-analytics.html), and reloads the
            // page so that gtag.js stops running.
            autoClear: {
                cookies: [ { name: /^_ga/ } ],
                reloadPage: true
            }
        }
    },
    language: {
        default: 'en',
        translations: {
            en: {
                consentModal: {
                    title: 'Tell us whether you accept cookies',
                    description: 'This website uses essential cookies to make it work. With your permission, it also uses performance cookies to help it work faster, and analytics cookies to understand how people use it.',
                    acceptAllBtn: 'Accept all',
                    acceptNecessaryBtn: 'Reject all',
                    showPreferencesBtn: 'Let me choose'
                },
                preferencesModal: {
                    title: 'Cookie preferences',
                    acceptAllBtn: 'Accept all',
                    acceptNecessaryBtn: 'Reject all',
                    savePreferencesBtn: 'Save settings',
                    closeIconLabel: 'Close',
                    sections: [
                        {
                            title: 'Cookie usage',
                            description: 'This website uses cookies to enhance your online experience. You can choose for each category to opt in or out whenever you want. For more details, please read the full <a href="#" class="cc-link modal-trigger" data-dialoghash="privacy" data-dialogid="privacy-page">privacy policy</a>.'
                        }, {
                            title: 'Strictly necessary cookies',
                            description: 'These cookies are essential for the proper functioning of this website. Without these cookies, the website would not remember your cookie preferences.',
                            linkedCategory: 'necessary'
                        }, {
                            title: 'Performance cookies',
                            description: 'These cookies allow the website to store data so the website works more efficiently between visits' + ( spacefinder.serviceWorker ? ', and can be opened without an internet connection.' : '.' ),
                            linkedCategory: 'performance'
                        }, {
                            title: 'Analytics cookies',
                            description: 'Analytics tools set cookies that store anonymised information about how you got to the site and what you click on while you are visiting the site. We do not allow other organisations to use or share the data about how you use this site.',
                            linkedCategory: 'analytics'
                        }, {
                            title: 'More information',
                            description: 'You can manage your privacy settings, including cookies, through your browser settings. Further information about cookies can be found on the <a target="_ico" href="https://ico.org.uk/">Information Commissioner’s Office website</a>.'
                        }
                    ]
                }
            }
        }
    },
    guiOptions: {
        consentModal: {
            layout: 'box',
            position: 'bottom center',
            flipButtons: false,
            equalWeightButtons: true
        },
        preferencesModal: {
            layout: 'bar',
            position: 'left'
        }
    },
    /* move the focus back to the app once the user has chosen (not on every visit) */
    onFirstConsent: focusOnMain,
    onChange: focusOnMain
});

/* the privacy policy link in the preferences opens the privacy page (components.mjs), so close the preferences first */
document.addEventListener( 'click', e => {
    if ( e.target.closest( '#cc-main .modal-trigger' ) ) {
        CookieConsent.hidePreferences();
    }
}, true );

function focusOnMain() {
    const main = document.getElementById( 'maincontainer' );
    if ( main ) {
        main.setAttribute( 'tabindex', '-1' );
        main.focus();
    }
}

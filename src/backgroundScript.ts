import config from './config';
import { CphSubmitResponse, CphEmptyResponse, CphCsesSubmitResponse } from './types';
import { handleCsesSubmit, handleSubmit } from './handleSubmit';
import log from './log';
import { CSES_STATUS_KEY } from './constants';
import browser from "webextension-polyfill";

const ALARM_NAME = 'checkCPH';

// Chrome stops an idle service worker, so an alarm wakes it up again. Firefox
// uses a persistent background page and does not request the alarms permission.
if (chrome.alarms) {
    const createAlarm = () => {
        chrome.alarms.create(ALARM_NAME, {
            periodInMinutes: config.alarmInterval / 60000,
        });
    };

    chrome.runtime.onInstalled.addListener(createAlarm);
    chrome.runtime.onStartup.addListener(createAlarm);
    chrome.alarms.onAlarm.addListener((alarm) => {
        if (alarm.name === ALARM_NAME) {
            startPolling();
        }
    });
}

const fetchCphResponse = async (): Promise<CphSubmitResponse | CphEmptyResponse | CphCsesSubmitResponse | null> => {
    try {
        const localData = await browser.storage.local.get(CSES_STATUS_KEY);

        const data = {
            csesStatus: localData[CSES_STATUS_KEY]
        }

        const request = new Request(config.cphServerEndpoint.href, {
            method: 'POST',
            headers: config.headers,
            body: JSON.stringify(data)
        });

        const cphResponse = await fetch(request);

        if (!cphResponse.ok) {
            log('Error while fetching cph response', cphResponse);
            return null;
        }

        return await cphResponse.json();
    } catch (err) {
        log('Error while fetching cph response', err);
        return null;
    }
};

const mainLoop = async () => {
    const response = await fetchCphResponse();
    if (!response) return;

    if ('empty' in response && response.empty) {
        log('Got empty valid response from CPH');
        return;
    }

    log('Got non-empty valid response from CPH');

    const { url } = response;

    if (url.includes("codeforces.com")) {
        handleSubmit(response as CphSubmitResponse);
    } else if (url.includes("cses.fi")) {
        handleCsesSubmit(response as CphCsesSubmitResponse);
    } else {
        log('Unsupported platform URL:', url);
    }
};

let interval: ReturnType<typeof setInterval> | undefined;

const startPolling = () => {
    if (interval !== undefined) return;
    interval = setInterval(mainLoop, config.loopTimeOut);
};

startPolling();

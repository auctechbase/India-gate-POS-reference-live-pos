import axios from "axios"; 
import { BACKEND_URL } from './config';
import Themeroutes from "./routes/Router";

import ShowError from './components/errors/ShowError';
import ScreenErrorBoundary from './components/errors/ScreenErrorBoundary';
import { reportToLog } from './helpers/errorLog';
import "./asset/css/materialdesignicons.min.css";
import "./asset/css/all.min.css";
import "./asset/css/fontawesome.min.css";
import 'datatables.net-dt'
import 'datatables.net-dt/css/dataTables.dataTables.css'
import 'jquery/dist/jquery.min.js';
import 'bootstrap/dist/js/bootstrap.min.js';

import { useSelector } from "react-redux";
import { useLocation, useNavigate, useRoutes } from "react-router-dom";
import { useEffect } from "react";
import { Warning } from "./helpers/utils";

const token = localStorage.getItem('pos-token');
let headers;
if(token) {
    headers = {
        'Content-Type' : 'application/json',
        'pos-token' : token
    }
} else {
    headers = { 'Content-Type' : 'application/json' }
}
axios.defaults.baseURL=BACKEND_URL;

axios.defaults.headers.common = headers;

function App() {

    let { userToken } = useSelector(state=>state.auth);
    const { error, errorCode } = useSelector( state => state.auth )
    let navigate = useNavigate();
    let location = useLocation();
    useEffect(()=> {
        if( userToken===null ) {
            navigate('/login')
        }
        if(localStorage.getItem('_last_location')) {
            if(location.pathname.indexOf('/customer')=== -1) {
                let to = localStorage.getItem('_last_location');
                localStorage.removeItem('_last_location');
                navigate(to)
            }
        }
        return () => {}

    },[ userToken, navigate ])

    useEffect(() => {
        const handleError = error => Warning(error);
        window.electronAPI?.hasError(handleError);
    },[])
    
    // Which screen is open, in the POS log: a later "stopped responding" or crash can then be
    // traced to the screen it happened on (the log of 2026-12-05 could not tell).
    useEffect(() => {
        reportToLog('screen', `Opened ${location.pathname}`, '', 'info');
    }, [location.pathname])

    const routing = useRoutes(Themeroutes);
    if(error) {
        if(errorCode===500) {
            return <ShowError error={error}/>
        }
    }
    // A screen that crashes shows "This screen had a problem" with Back to home / Reload instead of
    // a blank POS. Without a crash it changes nothing (the screens stay mounted as before).
    return <ScreenErrorBoundary screen={location.pathname}>{routing}</ScreenErrorBoundary>;
}

export default App;

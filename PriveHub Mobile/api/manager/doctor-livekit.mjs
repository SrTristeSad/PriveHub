import {allRooms} from '../services/realtime/livekit.mjs';
try{await allRooms();console.log('LIVEKIT_OK');}
catch(e){console.error('LIVEKIT_FAIL',e.code??e.name);process.exitCode=1;}

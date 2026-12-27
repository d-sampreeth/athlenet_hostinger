import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initDb, pool, query } from './db.js';
import { requireAuth, issueTokens } from './middleware/auth.js';
import { asyncHandler, clean, validPassword, validMobile, validExperience, normalizePhone, userMini, profileData, postData, notify, formatDate } from './utils.js';
import { listUserImages, removeStoredAssets, resolveMediaReference, resolveStoredReference, UploadError, uploadAssets, validateUploadFile } from './storage.js';
import { getCricketInningsTransition, getKhoKhoTurnTransition, getPeriodSettings, getScoringPlay, LIVE_SPORTS } from './live-sports.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';

const app=express();
const validISODate=value=>{
 const date=String(value??'');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
 const parsed=new Date(`${date}T00:00:00.000Z`);
 return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===date;
};
const validScheduledAt=value=>typeof value==='string'&&value.length<=40&&/^\d{4}-\d{2}-\d{2}T/.test(value)&&Number.isFinite(Date.parse(value));
const __dirname=path.dirname(fileURLToPath(import.meta.url));
const uploadDir=path.resolve(__dirname,'../uploads');
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:5*1024*1024,files:3}});
const imageSources=["'self'",'data:','https://images.unsplash.com'];
if(process.env.SUPABASE_URL)imageSources.push(new URL(process.env.SUPABASE_URL).origin);
const validateUploadedFiles=(req,res,next)=>{
 const files=req.file?[req.file]:Object.values(req.files||{}).flat();
 try {
  for(const file of files)validateUploadFile(file,file.fieldname);
  next();
 } catch(error) {
  next(error);
 }
};
const origins=(process.env.FRONTEND_ORIGINS||'http://localhost:5173').split(',').map(x=>x.trim());
app.use(helmet({contentSecurityPolicy:{directives:{imgSrc:imageSources}},crossOriginResourcePolicy:{policy:'cross-origin'}}));
app.use(cors({origin:(origin,cb)=>!origin||origins.includes('*')||origins.includes(origin)?cb(null,true):cb(new Error('Origin not allowed by CORS')),credentials:true}));
app.use(express.json({limit:'2mb'}));app.use(express.urlencoded({extended:true}));
app.use('/media',express.static(uploadDir));
const frontendDist = path.resolve(__dirname, '../frontend/dist');

app.use(express.static(frontendDist));

app.get('/', (req, res) => {
  res.sendFile(path.join(frontendDist, 'index.html'));
});
app.get('/health',(req,res)=>res.json({status:'ok',service:'athlenet-node-backend'}));
app.get('/api/health',(req,res)=>res.json({status:'ok'}));

const auth=(fn)=>[requireAuth,asyncHandler(fn)];
const verificationAdminNames=()=>new Set((process.env.ADMIN_USERNAMES||'').split(',').map(name=>name.trim().toLowerCase()).filter(Boolean));
const isVerificationAdmin=username=>verificationAdminNames().has(String(username||'').toLowerCase());
const verificationAdmin=fn=>[requireAuth,(req,res,next)=>isVerificationAdmin(req.user.username)?next():res.status(403).json({detail:'Verification administrator access is required.'}),asyncHandler(fn)];
const publicAsync=fn=>asyncHandler(fn);
const userByName=async username=>(await query('SELECT * FROM users WHERE username=$1',[username])).rows[0];
const profileId=async uid=>(await query('SELECT id FROM profiles WHERE user_id=$1',[uid])).rows[0]?.id;
const mini=async id=>userMini(id);
const notifyOnce=async(userId,message,link,dedupeKey)=>query(
 'INSERT INTO notifications(user_id,message,link,dedupe_key) VALUES($1,$2,$3,$4) ON CONFLICT(dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING',
 [userId,message,link,dedupeKey],
);
const notifyTournamentFollowers=async(tournamentId,message,dedupePrefix)=>{
 const followers=await query(`SELECT user_id FROM tournament_follows WHERE tournament_id=$1
 UNION SELECT f.user_id FROM tournament_team_follows f JOIN tournament_teams tt ON tt.id=f.team_id WHERE tt.tournament_id=$1`,[tournamentId]);
 await Promise.all(followers.rows.map(f=>notifyOnce(f.user_id,message,`/tournaments/${tournamentId}`,`${dedupePrefix}:${f.user_id}`)));
};
const notifyLocationSubscribers=async(tournamentId,sport,message,dedupePrefix)=>{
 const recipients=await query(`SELECT p.user_id FROM tournament_alert_preferences p JOIN tournaments t ON t.id=$1
 WHERE p.enabled=true AND p.user_id<>t.organizer_id AND (p.sport='' OR lower(p.sport)=lower($2))
 AND (p.state='' OR lower(p.state)=lower(t.state)) AND (p.district='' OR lower(p.district)=lower(t.district))
 AND (p.mandal='' OR lower(p.mandal)=lower(t.mandal)) AND (p.village='' OR lower(p.village)=lower(t.village))`,[tournamentId,sport]);
 await Promise.all(recipients.rows.map(recipient=>notifyOnce(recipient.user_id,message,`/tournaments/${tournamentId}`,`${dedupePrefix}:${recipient.user_id}`)));
};

// Authentication: preserves the frontend's /api/auth/register and /api/auth/login contract.
app.post('/api/auth/register',upload.fields([{name:'photo',maxCount:1},{name:'certificate',maxCount:1},{name:'achievement_proof',maxCount:1}]),validateUploadedFiles,publicAsync(async(req,res)=>{
 const d={...req.body};const email=clean(d.email).toLowerCase(),password=d.password;const role=d.role||'user',username=clean(d.username).toLowerCase(),maritalStatus=clean(d.marital_status),dateOfBirth=clean(d.date_of_birth);
 if(!email||!username||!password)return res.status(400).json({detail:'Username, email and password are required.'});
 if(username.length>150)return res.status(400).json({detail:'Username must be 150 characters or fewer.'});
 if(email.length>254)return res.status(400).json({detail:'Email address must be 254 characters or fewer.'});
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return res.status(400).json({detail:'Enter a valid email address.'});
 if(!validPassword(password))return res.status(400).json({detail:'Password must be at least 8 characters and include an uppercase letter, a lowercase letter, and a special character.'});
 if(maritalStatus&&!['Single','Married','Divorced','Prefer not to share'].includes(maritalStatus))return res.status(400).json({detail:'Select a valid marital status.'});
 const gender=clean(d.gender);if(gender&&!['Male','Female','Other','Prefer not to say'].includes(gender))return res.status(400).json({detail:'Select a valid gender.'});
 if(dateOfBirth){const parsed=new Date(`${dateOfBirth}T00:00:00Z`);if(!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)||Number.isNaN(parsed.valueOf())||parsed.toISOString().slice(0,10)!==dateOfBirth||dateOfBirth>new Date().toISOString().slice(0,10))return res.status(400).json({detail:'Enter a valid date of birth that is not in the future.'});}
 if(!['user','player','coach'].includes(role))return res.status(400).json({detail:'Invalid role.'});
 if(d.experience!==undefined&&!validExperience(d.experience))return res.status(400).json({detail:'Experience must be a non-negative whole number.'});
 const pincode=clean(d.pincode);if(pincode&&!/^[1-9][0-9]{5}$/.test(pincode))return res.status(400).json({pincode:['Enter a valid 6-digit Indian PIN code.']});
 const phone=clean(d.phone),phoneKey=normalizePhone(phone);if(!validMobile(phone))return res.status(400).json({detail:'Enter a 10-digit mobile number starting with 6, 7, 8, or 9. Each digit can appear at most 6 times.'});
 const exists=await query('SELECT 1 FROM users WHERE lower(username)=lower($1) OR lower(email)=lower($2)',[username,email]);if(exists.rowCount)return res.status(400).json({detail:'An account with this username/email already exists.'});
 if(phoneKey&&(await query('SELECT 1 FROM profiles WHERE phone_key=$1',[phoneKey])).rowCount)return res.status(400).json({detail:'An account with this mobile number already exists.'});
 const client=await pool.connect();let storedAssets=[],transactionStarted=false,committed=false;try{
 await client.query('BEGIN');transactionStarted=true;const hash=await bcrypt.hash(password,12);
 const u=(await client.query('INSERT INTO users(username,email,password_hash,first_name,last_name,date_of_birth,marital_status) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',[username,email,hash,clean(d.first_name),clean(d.last_name),dateOfBirth||null,maritalStatus])).rows[0];
 const {references,uploaded}=await uploadAssets({
  photo:req.files?.photo?.[0],
  certificate:role==='coach'?req.files?.certificate?.[0]:undefined,
  achievement_proof:role==='player'&&d.achievement_title?req.files?.achievement_proof?.[0]:undefined,
 },u.id);
 storedAssets=uploaded;
 const p=(await client.query('INSERT INTO profiles(user_id,role,phone,phone_key,location,pincode,bio,interests,photo) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',[u.id,role,phone,phoneKey||null,clean(d.location),pincode,clean(d.bio),clean(d.interests),references.photo||''])).rows[0];
 if(role==='coach')await client.query('INSERT INTO coach_profiles(profile_id,age,gender,sport,experience,academy,certificate,government_recognition) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[p.id,d.age||null,clean(d.gender),clean(d.sport),Number(d.experience)||0,clean(d.academy),references.certificate||'',clean(d.government_recognition)]);
 if(role==='player'){const pp=(await client.query('INSERT INTO player_profiles(profile_id,age,gender,sport,level,district,state,experience,ranking,statistics) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id',[p.id,d.age||null,gender,clean(d.sport),clean(d.level),clean(d.district),clean(d.state),Number(d.experience)||0,clean(d.ranking),clean(d.statistics)])).rows[0];if(d.achievement_title)await client.query('INSERT INTO achievements(player_id,title,description,year,proof) VALUES($1,$2,$3,$4,$5)',[pp.id,clean(d.achievement_title),clean(d.achievement_description),d.achievement_year||null,references.achievement_proof||'']);}
 await client.query('COMMIT');committed=true;const tokens=issueTokens(u);res.status(201).json({...tokens,user:await mini(u.id)});
 }catch(e){if(!committed){if(transactionStarted){try{await client.query('ROLLBACK');}catch(rollbackError){console.error('Failed to roll back registration.',rollbackError);}}if(storedAssets.length){try{await removeStoredAssets(storedAssets);}catch(cleanupError){console.error('Failed to clean up registration uploads.',cleanupError);}}}throw e;}finally{client.release();}
}));
app.post('/api/auth/login',publicAsync(async(req,res)=>{
 const username=clean(req.body.username),password=req.body.password;
 const u=(await query('SELECT * FROM users WHERE username=$1 OR lower(email)=lower($1)',[username])).rows[0];
 if(!u||!u.is_active||!(await bcrypt.compare(password||'',u.password_hash)))return res.status(401).json({detail:'Invalid credentials.'});
 res.json({...issueTokens(u),user:await mini(u.id)});
}));
app.post('/api/token/refresh',publicAsync(async(req,res)=>{
 try{const payload=jwt.verify(req.body.refresh,process.env.JWT_REFRESH_SECRET);const u=(await query('SELECT * FROM users WHERE id=$1 AND is_active=true',[payload.id])).rows[0];if(!u)return res.status(401).json({detail:'Invalid refresh token.'});res.json({access:jwt.sign({id:u.id,username:u.username},process.env.JWT_ACCESS_SECRET,{expiresIn:'4h'})});}
 catch{return res.status(401).json({detail:'Invalid or expired refresh token.'});}
}));

// Current profile /me/
app.get('/api/me',...auth(async(req,res)=>res.json({...await profileData(req.user.id,req.user.id),is_verification_admin:isVerificationAdmin(req.user.username)})));
app.get('/api/me/media',...auth(async(req,res)=>res.json(await listUserImages(req.user.id))));
app.get('/api/admin/verifications',...verificationAdmin(async(req,res)=>{
 const coaches=await query(`SELECT cp.id AS verification_id,u.username,u.first_name,u.last_name,cp.sport,cp.academy,cp.certificate AS document,'coach' AS role
 FROM coach_profiles cp JOIN profiles p ON p.id=cp.profile_id JOIN users u ON u.id=p.user_id
 WHERE cp.verification_status='pending' AND cp.certificate<>'' ORDER BY p.created_at`);
 const players=await query(`SELECT pp.id AS verification_id,u.username,u.first_name,u.last_name,pp.sport,a.title AS document_title,a.proof AS document,'player' AS role
 FROM player_profiles pp JOIN profiles p ON p.id=pp.profile_id JOIN users u ON u.id=p.user_id
 JOIN LATERAL (SELECT title,proof FROM achievements WHERE player_id=pp.id AND proof<>'' ORDER BY created_at,id LIMIT 1) a ON TRUE
 WHERE pp.verification_status='pending' ORDER BY p.created_at`);
 const requests=[...coaches.rows,...players.rows];
 res.json(await Promise.all(requests.map(async request=>({ ...request,document_label:request.role==='coach'?'coaching certificate':'achievement proof',document_url:await resolveStoredReference(request.document),document:undefined }))));
}));
app.patch('/api/admin/verifications/:role/:id',...verificationAdmin(async(req,res)=>{
 const {role,id}=req.params,decision=clean(req.body.decision),note=clean(req.body.note);
 if(!/^\d+$/.test(id)||!['coach','player'].includes(role)||!['verified','rejected'].includes(decision))return res.status(400).json({detail:'Invalid verification review request.'});
 if(decision==='rejected'&&!note)return res.status(400).json({detail:'Provide a reason when rejecting a verification request.'});
 const table=role==='coach'?'coach_profiles':'player_profiles';
 const updated=await query(`UPDATE ${table} SET verified=$1,verification_status=$2,verification_note=$3 WHERE id=$4 AND verification_status='pending' RETURNING id`,[decision==='verified',decision,note,id]);
 if(!updated.rowCount)return res.status(404).json({detail:'Pending verification request not found.'});
 res.json({id:updated.rows[0].id,role,verification_status:decision});
}));
app.get('/api/tournaments',publicAsync(async(req,res)=>{
 const values=[],conditions=["t.status='approved'"];
 const add=(sql,value)=>{values.push(value);conditions.push(sql.replace('?',`$${values.length}`));};
 if(clean(req.query.sport))add('lower(t.sport)=lower(?)',clean(req.query.sport));
 if(clean(req.query.level))add('lower(t.level)=lower(?)',clean(req.query.level));
 for(const field of ['state','district','mandal','village'])if(clean(req.query[field]))add(`t.${field} ILIKE ?`,`%${clean(req.query[field])}%`);
 const term=clean(req.query.q);
 if(term){values.push(`%${term}%`);const parameter=`$${values.length}`;conditions.push(`(t.name ILIKE ${parameter} OR t.sport ILIKE ${parameter} OR t.venue ILIKE ${parameter} OR t.village ILIKE ${parameter} OR t.mandal ILIKE ${parameter} OR t.district ILIKE ${parameter} OR EXISTS(SELECT 1 FROM tournament_teams tt WHERE tt.tournament_id=t.id AND tt.name ILIKE ${parameter}))`);}
 const matchStatus=clean(req.query.match_status);
 if(matchStatus==='live')conditions.push("EXISTS(SELECT 1 FROM kabaddi_matches m WHERE m.tournament_id=t.id AND m.status IN ('live','paused','halftime'))");
 if(matchStatus==='completed')conditions.push("EXISTS(SELECT 1 FROM kabaddi_matches m WHERE m.tournament_id=t.id AND m.status='finished')");
 let order='t.created_at DESC,t.id DESC';
 if(clean(req.query.sort)==='starting_soon')order='CASE WHEN t.start_date>=CURRENT_DATE THEN 0 ELSE 1 END,t.start_date ASC,t.created_at DESC';
 if(clean(req.query.sort)==='recently_updated')order='t.updated_at DESC,t.id DESC';
 const result=await query(`SELECT t.id,t.name,t.sport,t.level,t.start_date,t.end_date,t.venue,t.village,t.mandal,t.district,t.state,t.description,t.status,t.created_at,t.updated_at,true AS verified,u.username AS organizer,
 (SELECT COUNT(*) FROM tournament_teams tt WHERE tt.tournament_id=t.id)::int AS team_count,
 (SELECT COUNT(*) FROM kabaddi_matches m WHERE m.tournament_id=t.id)::int AS match_count
 FROM tournaments t JOIN users u ON u.id=t.organizer_id WHERE ${conditions.join(' AND ')} ORDER BY ${order} LIMIT 100`,values);
 res.json(result.rows.map(t=>({...t,start_date:formatDate(t.start_date),end_date:formatDate(t.end_date)})));
}));
app.get('/api/tournaments/:id',publicAsync(async(req,res)=>{
 if(!/^\d+$/.test(req.params.id))return res.status(404).json({detail:'Tournament not found.'});
 const result=await query(`SELECT t.id,t.name,t.sport,t.level,t.start_date,t.end_date,t.venue,t.village,t.mandal,t.district,t.state,t.description,t.status,t.created_at,t.updated_at,u.username AS organizer,true AS verified
 FROM tournaments t JOIN users u ON u.id=t.organizer_id WHERE t.id=$1 AND t.status='approved'`,[req.params.id]);
 if(!result.rowCount)return res.status(404).json({detail:'Tournament not found.'});
 const tournament=result.rows[0];
 const [teams,matches]=await Promise.all([
  query('SELECT id,name,captain_name,logo,photo FROM tournament_teams WHERE tournament_id=$1 ORDER BY name',[tournament.id]),
  query(`SELECT m.id,m.team_a,m.team_b,m.team_a_id,m.team_b_id,m.team_photo_a,m.team_photo_b,m.captain_a,m.captain_b,m.venue,m.sport,m.score_a,m.score_b,m.wickets_a,m.wickets_b,m.sets_a,m.sets_b,m.balls_a,m.balls_b,m.period,m.period_minutes,m.clock_seconds,m.clock_started_at,m.status,m.scheduled_at,m.created_at,m.updated_at,u.username AS creator,
  CASE WHEN m.status='live' AND m.clock_started_at IS NOT NULL THEN GREATEST(0,m.clock_seconds-FLOOR(EXTRACT(EPOCH FROM (NOW()-m.clock_started_at)))::int) ELSE m.clock_seconds END AS seconds_remaining,NOW() AS clock_as_of
  FROM kabaddi_matches m JOIN users u ON u.id=m.created_by WHERE m.tournament_id=$1 ORDER BY CASE m.status WHEN 'live' THEN 0 WHEN 'paused' THEN 1 WHEN 'halftime' THEN 2 WHEN 'scheduled' THEN 3 ELSE 4 END,m.scheduled_at ASC NULLS LAST,m.updated_at DESC`,[tournament.id]),
 ]);
 res.json({...tournament,start_date:formatDate(tournament.start_date),end_date:formatDate(tournament.end_date),teams:teams.rows,matches:matches.rows});
}));
app.get('/api/organizer/tournaments',...auth(async(req,res)=>{
 const result=await query(`SELECT t.*,false AS verified FROM tournaments t WHERE t.organizer_id=$1 ORDER BY t.updated_at DESC,t.id DESC`,[req.user.id]);
 res.json(result.rows.map(t=>({...t,start_date:formatDate(t.start_date),end_date:formatDate(t.end_date)})));
}));
app.get('/api/organizer/tournaments/:id',...auth(async(req,res)=>{
 if(!/^\d+$/.test(req.params.id))return res.status(404).json({detail:'Tournament not found.'});
 const result=await query(`SELECT t.*,u.username AS organizer FROM tournaments t JOIN users u ON u.id=t.organizer_id WHERE t.id=$1 AND t.organizer_id=$2`,[req.params.id,req.user.id]);
 if(!result.rowCount)return res.status(404).json({detail:'Tournament not found or you do not manage it.'});
 const tournament=result.rows[0];
 const [teams,matches]=await Promise.all([
  query('SELECT id,name,captain_name,logo,photo FROM tournament_teams WHERE tournament_id=$1 ORDER BY name',[tournament.id]),
  query(`SELECT id,team_a,team_b,team_a_id,team_b_id,captain_a,captain_b,venue,sport,score_a,score_b,status,scheduled_at,created_at,updated_at FROM kabaddi_matches WHERE tournament_id=$1 ORDER BY scheduled_at NULLS LAST,updated_at DESC`,[tournament.id]),
 ]);
 res.json({...tournament,start_date:formatDate(tournament.start_date),end_date:formatDate(tournament.end_date),teams:teams.rows,matches:matches.rows});
}));
app.post('/api/organizer/tournaments',...auth(async(req,res)=>{
 const d=req.body,name=clean(d.name),sport=clean(d.sport),level=clean(d.level),startDate=clean(d.start_date),endDate=clean(d.end_date);
 if(!name||name.length>180||!sport||sport.length>80||!['District','Mandal','State'].includes(level))return res.status(400).json({detail:'Enter a tournament name, sport, and valid District, Mandal, or State level.'});
 if(!validISODate(startDate)||!validISODate(endDate)||endDate<startDate)return res.status(400).json({detail:'Enter valid tournament dates; the end date cannot be before the start date.'});
 const venue=clean(d.venue),village=clean(d.village),mandal=clean(d.mandal),district=clean(d.district),state=clean(d.state),description=clean(d.description);
 if(venue.length>180||village.length>100||mandal.length>100||district.length>100||state.length>100||description.length>5000)return res.status(400).json({detail:'Tournament location fields are too long.'});
 const created=await query(`INSERT INTO tournaments(organizer_id,name,sport,level,start_date,end_date,venue,village,mandal,district,state,description)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,[req.user.id,name,sport,level,startDate,endDate,venue,village,mandal,district,state,description]);
 const tournament=created.rows[0];
 const watchers=await query(`SELECT user_id FROM tournament_alert_preferences p WHERE p.enabled=true
 AND (p.sport='' OR lower(p.sport)=lower($1)) AND (p.state='' OR lower(p.state)=lower($2))
 AND (p.district='' OR lower(p.district)=lower($3)) AND (p.mandal='' OR lower(p.mandal)=lower($4))
 AND (p.village='' OR lower(p.village)=lower($5)) AND p.user_id<>$6`,[sport,state,district,mandal,village,req.user.id]);
 res.status(201).json({...tournament,start_date:formatDate(tournament.start_date),end_date:formatDate(tournament.end_date)});
 await Promise.all(watchers.rows.map(watcher=>notifyOnce(watcher.user_id,`New ${sport} tournament: ${name}.`,`/tournaments/${tournament.id}`,`tournament:${tournament.id}:new:${watcher.user_id}`)));
}));
app.patch('/api/organizer/tournaments/:id',...auth(async(req,res)=>{
 if(!/^\d+$/.test(req.params.id))return res.status(404).json({detail:'Tournament not found.'});
 const d=req.body,current=(await query('SELECT * FROM tournaments WHERE id=$1 AND organizer_id=$2',[req.params.id,req.user.id])).rows[0];
 if(!current)return res.status(404).json({detail:'Tournament not found or you do not manage it.'});
 if(current.status==='suspended')return res.status(409).json({detail:'A suspended tournament cannot be edited.'});
 const fields={name:clean(d.name??current.name),sport:clean(d.sport??current.sport),level:clean(d.level??current.level),start_date:clean(d.start_date??formatDate(current.start_date)),end_date:clean(d.end_date??formatDate(current.end_date)),venue:clean(d.venue??current.venue),village:clean(d.village??current.village),mandal:clean(d.mandal??current.mandal),district:clean(d.district??current.district),state:clean(d.state??current.state),description:clean(d.description??current.description)};
 if(!fields.name||fields.name.length>180||!fields.sport||fields.sport.length>80||!['District','Mandal','State'].includes(fields.level)||!validISODate(fields.start_date)||!validISODate(fields.end_date)||fields.end_date<fields.start_date)return res.status(400).json({detail:'Check the tournament name, sport, level, and dates.'});
 if(fields.venue.length>180||fields.village.length>100||fields.mandal.length>100||fields.district.length>100||fields.state.length>100||fields.description.length>5000)return res.status(400).json({detail:'Tournament location fields are too long.'});
 const updated=await query(`UPDATE tournaments SET name=$1,sport=$2,level=$3,start_date=$4,end_date=$5,venue=$6,village=$7,mandal=$8,district=$9,state=$10,description=$11,status='pending',rejection_reason='',updated_at=NOW() WHERE id=$12 RETURNING *`,
 [fields.name,fields.sport,fields.level,fields.start_date,fields.end_date,fields.venue,fields.village,fields.mandal,fields.district,fields.state,fields.description,req.params.id]);
 res.json({...updated.rows[0],start_date:formatDate(updated.rows[0].start_date),end_date:formatDate(updated.rows[0].end_date)});
}));
app.get('/api/admin/tournaments',...verificationAdmin(async(req,res)=>{
 const status=clean(req.query.status);
 const values=[],filter=['pending','approved','rejected','suspended'].includes(status)?`WHERE t.status=$1`:'';
 if(filter)values.push(status);
 const result=await query(`SELECT t.*,u.username AS organizer,u.first_name AS organizer_first_name,u.last_name AS organizer_last_name,
 p.phone AS organizer_phone,p.location AS organizer_location,p.pincode AS organizer_pincode,
 COALESCE((SELECT json_agg(json_build_object('decision',h.decision,'reason',h.reason,'created_at',h.created_at,'reviewer',reviewer.username) ORDER BY h.created_at DESC)
 FROM tournament_verification_history h JOIN users reviewer ON reviewer.id=h.admin_id WHERE h.tournament_id=t.id),'[]'::json) AS verification_history
 FROM tournaments t JOIN users u ON u.id=t.organizer_id LEFT JOIN profiles p ON p.user_id=u.id ${filter} ORDER BY CASE t.status WHEN 'pending' THEN 0 ELSE 1 END,t.created_at DESC`,values);
 res.json(result.rows.map(t=>({...t,start_date:formatDate(t.start_date),end_date:formatDate(t.end_date)})));
}));
app.patch('/api/admin/tournaments/:id',...verificationAdmin(async(req,res)=>{
 const id=req.params.id,decision=clean(req.body.decision),reason=clean(req.body.reason);
 if(!/^\d+$/.test(id)||!['approved','rejected','suspended'].includes(decision))return res.status(400).json({detail:'Select a valid tournament review decision.'});
 if(['rejected','suspended'].includes(decision)&&!reason)return res.status(400).json({detail:'A reason is required when rejecting or suspending a tournament.'});
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  const updated=await client.query(`UPDATE tournaments SET status=$1,rejection_reason=$2,updated_at=NOW() WHERE id=$3 ${decision==='suspended'?"AND status='approved'":''} RETURNING *`,[decision,reason,id]);
  if(!updated.rowCount){await client.query('ROLLBACK');return res.status(404).json({detail:'Tournament not found or not eligible for this review decision.'});}
  await client.query('INSERT INTO tournament_verification_history(tournament_id,admin_id,decision,reason) VALUES($1,$2,$3,$4)',[id,req.user.id,decision,reason]);
  await client.query('COMMIT');
  res.json({...updated.rows[0],start_date:formatDate(updated.rows[0].start_date),end_date:formatDate(updated.rows[0].end_date)});
  if(decision==='approved')await notifyTournamentFollowers(id,`Tournament verified: ${updated.rows[0].name}.`,`tournament:${id}:verified`);
 }catch(error){try{await client.query('ROLLBACK');}catch(rollbackError){console.error('Failed to roll back tournament verification.',rollbackError);}throw error;}
 finally{client.release();}
}));
app.get('/api/tournaments/:id/history',publicAsync(async(req,res)=>{
 if(!/^\d+$/.test(req.params.id))return res.status(404).json({detail:'Tournament not found.'});
 const result=await query(`SELECT h.decision,h.reason,h.created_at,u.username AS reviewer FROM tournament_verification_history h JOIN tournaments t ON t.id=h.tournament_id JOIN users u ON u.id=h.admin_id WHERE h.tournament_id=$1 AND t.status='approved' ORDER BY h.created_at DESC`,[req.params.id]);
 res.json(result.rows);
}));
app.post('/api/tournaments/:id/follow',...auth(async(req,res)=>{
 if(!/^\d+$/.test(req.params.id))return res.status(404).json({detail:'Tournament not found.'});
 const exists=await query("SELECT id FROM tournaments WHERE id=$1 AND status='approved'",[req.params.id]);
 if(!exists.rowCount)return res.status(404).json({detail:'Tournament not found.'});
 const existing=await query('SELECT 1 FROM tournament_follows WHERE user_id=$1 AND tournament_id=$2',[req.user.id,req.params.id]);
 if(existing.rowCount)await query('DELETE FROM tournament_follows WHERE user_id=$1 AND tournament_id=$2',[req.user.id,req.params.id]);
 else await query('INSERT INTO tournament_follows(user_id,tournament_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[req.user.id,req.params.id]);
 res.json({following:!existing.rowCount});
}));
app.get('/api/tournaments/:id/follow',...auth(async(req,res)=>{
 if(!/^\d+$/.test(req.params.id))return res.status(404).json({detail:'Tournament not found.'});
 const followed=await query(`SELECT 1 FROM tournament_follows f JOIN tournaments t ON t.id=f.tournament_id
 WHERE f.user_id=$1 AND f.tournament_id=$2 AND t.status='approved'`,[req.user.id,req.params.id]);
 res.json({following:Boolean(followed.rowCount)});
}));
app.post('/api/teams/:id/follow',...auth(async(req,res)=>{
 if(!/^\d+$/.test(req.params.id))return res.status(404).json({detail:'Team not found.'});
 const team=await query(`SELECT tt.id FROM tournament_teams tt JOIN tournaments t ON t.id=tt.tournament_id WHERE tt.id=$1 AND t.status='approved'`,[req.params.id]);
 if(!team.rowCount)return res.status(404).json({detail:'Team not found.'});
 const existing=await query('SELECT 1 FROM tournament_team_follows WHERE user_id=$1 AND team_id=$2',[req.user.id,req.params.id]);
 if(existing.rowCount)await query('DELETE FROM tournament_team_follows WHERE user_id=$1 AND team_id=$2',[req.user.id,req.params.id]);
 else await query('INSERT INTO tournament_team_follows(user_id,team_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[req.user.id,req.params.id]);
 res.json({following:!existing.rowCount});
}));
app.get('/api/teams/:id/follow',...auth(async(req,res)=>{
 if(!/^\d+$/.test(req.params.id))return res.status(404).json({detail:'Team not found.'});
 const followed=await query(`SELECT 1 FROM tournament_team_follows f JOIN tournament_teams tt ON tt.id=f.team_id JOIN tournaments t ON t.id=tt.tournament_id
 WHERE f.user_id=$1 AND f.team_id=$2 AND t.status='approved'`,[req.user.id,req.params.id]);
 res.json({following:Boolean(followed.rowCount)});
}));
app.post('/api/tournaments/:id/teams',...auth(async(req,res)=>{
 const id=req.params.id,name=clean(req.body.name),captain=clean(req.body.captain_name),logo=clean(req.body.logo),photo=clean(req.body.photo);
 const tournament=(await query('SELECT status FROM tournaments WHERE id=$1 AND organizer_id=$2',[id,req.user.id])).rows[0];
 if(!/^\d+$/.test(id)||!tournament)return res.status(404).json({detail:'Tournament not found or you do not manage it.'});
 if(tournament.status==='suspended')return res.status(409).json({detail:'Teams cannot be changed while a tournament is suspended.'});
 if(!name||name.length>120||captain.length>120||logo.length>1000||photo.length>1000)return res.status(400).json({detail:'Enter a team name and valid captain and image details.'});
 try{
  const team=await query('INSERT INTO tournament_teams(tournament_id,name,captain_name,logo,photo) VALUES($1,$2,$3,$4,$5) RETURNING *',[id,name,captain,logo,photo]);
  res.status(201).json(team.rows[0]);
 }catch(error){if(error.code==='23505')return res.status(409).json({detail:'A team with that name is already in this tournament.'});throw error;}
}));
app.patch('/api/tournaments/:id/teams/:teamId',...auth(async(req,res)=>{
 const {id,teamId}=req.params;
 if(!/^\d+$/.test(id)||!/^\d+$/.test(teamId))return res.status(404).json({detail:'Team not found.'});
 const owned=await query('SELECT 1 FROM tournaments WHERE id=$1 AND organizer_id=$2 AND status<>\'suspended\'',[id,req.user.id]);
 if(!owned.rowCount)return res.status(404).json({detail:'Tournament not found or you do not manage it.'});
 const current=(await query('SELECT * FROM tournament_teams WHERE id=$1 AND tournament_id=$2',[teamId,id])).rows[0];
 if(!current)return res.status(404).json({detail:'Team not found.'});
 const name=clean(req.body.name??current.name),captain=clean(req.body.captain_name??current.captain_name),logo=clean(req.body.logo??current.logo),photo=clean(req.body.photo??current.photo);
 if(!name||name.length>120||captain.length>120||logo.length>1000||photo.length>1000)return res.status(400).json({detail:'Enter a team name and valid captain and image details.'});
 try{const team=await query('UPDATE tournament_teams SET name=$1,captain_name=$2,logo=$3,photo=$4 WHERE id=$5 AND tournament_id=$6 RETURNING *',[name,captain,logo,photo,teamId,id]);res.json(team.rows[0]);}
 catch(error){if(error.code==='23505')return res.status(409).json({detail:'A team with that name is already in this tournament.'});throw error;}
}));
app.delete('/api/tournaments/:id/teams/:teamId',...auth(async(req,res)=>{
 const {id,teamId}=req.params;
 if(!/^\d+$/.test(id)||!/^\d+$/.test(teamId))return res.status(404).json({detail:'Team not found.'});
 const deleted=await query(`DELETE FROM tournament_teams tt USING tournaments t WHERE tt.id=$1 AND tt.tournament_id=$2 AND t.id=tt.tournament_id AND t.organizer_id=$3 AND t.status<>'suspended' RETURNING tt.id`,[teamId,id,req.user.id]);
 if(!deleted.rowCount)return res.status(404).json({detail:'Team not found or you do not manage it.'});
 res.json({success:true});
}));
app.post('/api/tournaments/:id/matches',...auth(async(req,res)=>{
 const tournamentId=req.params.id;
 if(!/^\d+$/.test(tournamentId))return res.status(404).json({detail:'Tournament not found.'});
 const tournament=(await query('SELECT * FROM tournaments WHERE id=$1 AND organizer_id=$2',[tournamentId,req.user.id])).rows[0];
 if(!tournament)return res.status(404).json({detail:'Tournament not found or you do not manage it.'});
 if(tournament.status==='suspended')return res.status(409).json({detail:'Matches cannot be scheduled while a tournament is suspended.'});
 const teamAId=clean(req.body.team_a_id),teamBId=clean(req.body.team_b_id),scheduledAt=clean(req.body.scheduled_at),venue=clean(req.body.venue??tournament.venue);
 if(!/^\d+$/.test(teamAId)||! /^\d+$/.test(teamBId)||teamAId===teamBId||!validScheduledAt(scheduledAt))return res.status(400).json({detail:'Choose two different tournament teams and a valid match date and time.'});
 const teams=await query('SELECT * FROM tournament_teams WHERE tournament_id=$1 AND id=ANY($2::bigint[])',[tournamentId,[teamAId,teamBId]]);
 if(teams.rowCount!==2)return res.status(400).json({detail:'Both teams must belong to this tournament.'});
 const byId=new Map(teams.rows.map(team=>[String(team.id),team])),a=byId.get(teamAId),b=byId.get(teamBId),sport=tournament.sport;
 if(!LIVE_SPORTS.includes(sport))return res.status(400).json({detail:'This sport can be scheduled, but live scoring is not available for it yet.'});
 const settings=getPeriodSettings(sport,req.body.duration_minutes);
 if(!settings)return res.status(400).json({detail:'Match periods must be a whole number between 1 and 240 minutes.'});
 const oversLimit=sport==='Cricket'?Number(req.body.overs_limit||20):20;
 if(sport==='Cricket'&&(!Number.isInteger(oversLimit)||oversLimit<1||oversLimit>50))return res.status(400).json({detail:'Cricket overs must be a whole number between 1 and 50.'});
 if(venue.length>120)return res.status(400).json({detail:'Match venue must be 120 characters or fewer.'});
 const created=await query(`INSERT INTO kabaddi_matches(team_a,team_b,team_photo_a,team_photo_b,captain_a,captain_b,team_a_id,team_b_id,tournament_id,scheduled_at,venue,sport,overs_limit,period_minutes,clock_seconds,clock_started_at,status,created_by)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,NULL,'scheduled',$16)
 RETURNING *,NOW() AS clock_as_of`,[a.name,b.name,a.photo||a.logo,b.photo||b.logo,a.captain_name,b.captain_name,a.id,b.id,tournamentId,scheduledAt,venue,sport,oversLimit,settings.periodMinutes,settings.clockSeconds,req.user.id]);
 const scheduledMessage=`New match scheduled: ${a.name} vs ${b.name}.`;
 res.status(201).json({...created.rows[0],seconds_remaining:settings.clockSeconds,events:[]});
 await Promise.all([
  notifyTournamentFollowers(tournamentId,scheduledMessage,`match:${created.rows[0].id}:scheduled`),
  notifyLocationSubscribers(tournamentId,sport,scheduledMessage,`match:${created.rows[0].id}:scheduled`),
 ]);
}));
app.post('/api/tournaments/:id/matches/:matchId/staff',...auth(async(req,res)=>{
 const {id,matchId}=req.params,username=clean(req.body.username).toLowerCase(),role=clean(req.body.role);
 if(!/^\d+$/.test(id)||!/^\d+$/.test(matchId)||!username||!['scorer','referee'].includes(role))return res.status(400).json({detail:'Choose a tournament match, username, and scorer or referee permission.'});
 const owned=await query('SELECT 1 FROM tournaments WHERE id=$1 AND organizer_id=$2',[id,req.user.id]);
 if(!owned.rowCount)return res.status(404).json({detail:'Tournament not found or you do not manage it.'});
 const staffUser=(await query('SELECT id FROM users WHERE lower(username)=lower($1) AND is_active=true',[username])).rows[0];
 const match=(await query('SELECT id FROM kabaddi_matches WHERE id=$1 AND tournament_id=$2',[matchId,id])).rows[0];
 if(!staffUser||!match)return res.status(404).json({detail:'Active user or tournament match not found.'});
 const assigned=await query(`INSERT INTO tournament_match_staff(match_id,user_id,role) VALUES($1,$2,$3)
 ON CONFLICT(match_id,user_id) DO UPDATE SET role=EXCLUDED.role,assigned_at=NOW() RETURNING match_id,user_id,role`,[matchId,staffUser.id,role]);
 res.status(201).json({...assigned.rows[0],username});
}));
app.delete('/api/tournaments/:id/matches/:matchId/staff/:userId',...auth(async(req,res)=>{
 const {id,matchId,userId}=req.params;
 if(!/^\d+$/.test(id)||!/^\d+$/.test(matchId)||!/^\d+$/.test(userId))return res.status(404).json({detail:'Match assignment not found.'});
 const deleted=await query(`DELETE FROM tournament_match_staff s USING kabaddi_matches m,tournaments t WHERE s.match_id=m.id AND m.tournament_id=t.id AND t.id=$1 AND t.organizer_id=$2 AND m.id=$3 AND s.user_id=$4 RETURNING s.user_id`,[id,req.user.id,matchId,userId]);
 if(!deleted.rowCount)return res.status(404).json({detail:'Match assignment not found or you do not manage it.'});
 res.json({success:true});
}));
app.get('/api/me/tournament-alerts',...auth(async(req,res)=>{
 const result=await query('SELECT enabled,sport,state,district,mandal,village FROM tournament_alert_preferences WHERE user_id=$1',[req.user.id]);
 res.json(result.rows[0]||{enabled:false,sport:'',state:'',district:'',mandal:'',village:''});
}));
app.put('/api/me/tournament-alerts',...auth(async(req,res)=>{
 const d=req.body,values={enabled:d.enabled===true,sport:clean(d.sport),state:clean(d.state),district:clean(d.district),mandal:clean(d.mandal),village:clean(d.village)};
 if(values.sport.length>80||values.state.length>100||values.district.length>100||values.mandal.length>100||values.village.length>100)return res.status(400).json({detail:'One or more alert preference fields are too long.'});
 const result=await query(`INSERT INTO tournament_alert_preferences(user_id,enabled,sport,state,district,mandal,village) VALUES($1,$2,$3,$4,$5,$6,$7)
 ON CONFLICT(user_id) DO UPDATE SET enabled=EXCLUDED.enabled,sport=EXCLUDED.sport,state=EXCLUDED.state,district=EXCLUDED.district,mandal=EXCLUDED.mandal,village=EXCLUDED.village
 RETURNING enabled,sport,state,district,mandal,village`,[req.user.id,values.enabled,values.sport,values.state,values.district,values.mandal,values.village]);
 res.json(result.rows[0]);
}));
app.get(['/api/live-matches','/api/kabaddi/matches'],publicAsync(async(req,res)=>{
 const matches=await query(`SELECT m.id,m.team_a,m.team_b,m.team_photo_a,m.team_photo_b,m.venue,m.sport,m.score_a,m.score_b,m.period,m.period_minutes,m.clock_seconds,m.clock_started_at,m.status,m.overs_limit,m.wickets_a,m.wickets_b,m.balls_a,m.balls_b,m.sets_a,m.sets_b,m.active_team,m.created_by,m.created_at,m.updated_at,u.username AS creator,
 m.tournament_id,m.scheduled_at,m.captain_a,m.captain_b,t.name AS tournament_name,t.status AS tournament_status,
 CASE WHEN m.status='live' AND m.clock_started_at IS NOT NULL THEN GREATEST(0,m.clock_seconds-FLOOR(EXTRACT(EPOCH FROM (NOW()-m.clock_started_at)))::int) ELSE m.clock_seconds END AS seconds_remaining,
 NOW() AS clock_as_of
 FROM kabaddi_matches m JOIN users u ON u.id=m.created_by LEFT JOIN tournaments t ON t.id=m.tournament_id
 WHERE m.tournament_id IS NULL OR t.status='approved'
 ORDER BY CASE m.status WHEN 'live' THEN 0 WHEN 'paused' THEN 1 WHEN 'halftime' THEN 2 WHEN 'scheduled' THEN 3 ELSE 4 END,m.scheduled_at ASC NULLS LAST,m.updated_at DESC,m.id DESC LIMIT 100`);
 const ids=matches.rows.map(match=>match.id);
 const events=ids.length?await query(`SELECT id,match_id,team,event_type,points,created_at FROM kabaddi_match_events WHERE match_id=ANY($1::bigint[]) ORDER BY created_at DESC,id DESC`,[ids]):{rows:[]};
 const byMatch=new Map();
 for(const event of events.rows){const group=byMatch.get(event.match_id)||[];if(group.length<8)group.push(event);byMatch.set(event.match_id,group);}
 res.json(matches.rows.map(match=>({...match,events:byMatch.get(match.id)||[]})));
}));
app.get('/api/live-matches/:id/permission',...auth(async(req,res)=>{
 if(!/^\d+$/.test(req.params.id))return res.status(404).json({detail:'Match not found.'});
 const match=(await query('SELECT created_by FROM kabaddi_matches WHERE id=$1',[req.params.id])).rows[0];
 if(!match)return res.status(404).json({detail:'Match not found.'});
 const assigned=await query('SELECT 1 FROM tournament_match_staff WHERE match_id=$1 AND user_id=$2',[req.params.id,req.user.id]);
 res.json({can_manage:String(match.created_by)===String(req.user.id)||isVerificationAdmin(req.user.username)||Boolean(assigned.rowCount)});
}));
app.get('/api/me/assigned-matches',...auth(async(req,res)=>{
 const result=await query(`SELECT m.id,m.tournament_id,m.sport,m.team_a,m.team_b,m.status,s.role
 FROM tournament_match_staff s JOIN kabaddi_matches m ON m.id=s.match_id
 LEFT JOIN tournaments t ON t.id=m.tournament_id
 WHERE s.user_id=$1 AND (m.tournament_id IS NULL OR t.status='approved') ORDER BY m.scheduled_at NULLS LAST,m.updated_at DESC`,[req.user.id]);
 res.json(result.rows);
}));
app.post(['/api/live-matches','/api/kabaddi/matches'],requireAuth,upload.fields([{name:'team_photo_a',maxCount:1},{name:'team_photo_b',maxCount:1}]),validateUploadedFiles,asyncHandler(async(req,res)=>{
 const teamA=clean(req.body.team_a),teamB=clean(req.body.team_b),venue=clean(req.body.venue),sport=clean(req.body.sport)||'Kabaddi';
 if(!teamA||!teamB||teamA.length>80||teamB.length>80)return res.status(400).json({detail:'Enter both team names (up to 80 characters each).'});
 if(teamA.toLowerCase()===teamB.toLowerCase())return res.status(400).json({detail:'Choose two different teams.'});
 if(venue.length>120)return res.status(400).json({detail:'Venue must be 120 characters or fewer.'});
 if(!LIVE_SPORTS.includes(sport))return res.status(400).json({detail:'Select a sport with live scoring enabled.'});
 const periodSettings=getPeriodSettings(sport,req.body.period_minutes);
 if(!periodSettings)return res.status(400).json({detail:'Match periods must be a whole number between 1 and 240 minutes.'});
 const oversLimit=sport==='Cricket'?Number(req.body.overs_limit||20):20;
 if(sport==='Cricket'&&(!Number.isInteger(oversLimit)||oversLimit<1||oversLimit>50))return res.status(400).json({detail:'Cricket overs must be a whole number between 1 and 50.'});
 const {references,uploaded}=await uploadAssets({
  team_photo_a:req.files?.team_photo_a?.[0],
  team_photo_b:req.files?.team_photo_b?.[0],
 },req.user.id);
 let match;
 const {periodMinutes,clockSeconds}=periodSettings;
 try {
  match=(await query(`INSERT INTO kabaddi_matches(team_a,team_b,team_photo_a,team_photo_b,captain_a,captain_b,venue,sport,overs_limit,period_minutes,clock_seconds,clock_started_at,created_by)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,CASE WHEN $11>0 THEN NOW() ELSE NULL END,$12) RETURNING *,NOW() AS clock_as_of`,
  [teamA,teamB,references.team_photo_a||'',references.team_photo_b||'',clean(req.body.captain_a),clean(req.body.captain_b),venue,sport,oversLimit,periodMinutes,clockSeconds,req.user.id])).rows[0];
 } catch(error) {
  try { await removeStoredAssets(uploaded); } catch(cleanupError) { console.error('Failed to clean up team captain photo uploads.',cleanupError); }
  throw error;
 }
 res.status(201).json({...match,seconds_remaining:clockSeconds,creator:req.user.username,events:[]});
}));
app.post(['/api/live-matches/:id/events','/api/kabaddi/matches/:id/events'],...auth(async(req,res)=>{
 const {id}=req.params,team=clean(req.body.team),eventType=clean(req.body.event_type);
 if(!/^\d+$/.test(id)||!['a','b'].includes(team))return res.status(400).json({detail:'Select a valid team and scoring play.'});
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  const match=(await client.query('SELECT * FROM kabaddi_matches WHERE id=$1 FOR UPDATE',[id])).rows[0];
  const allowed=match&&(
   String(match.created_by)===String(req.user.id)||
   isVerificationAdmin(req.user.username)||
   (await client.query('SELECT 1 FROM tournament_match_staff WHERE match_id=$1 AND user_id=$2',[id,req.user.id])).rowCount>0
  );
  if(!allowed){await client.query('ROLLBACK');return res.status(404).json({detail:'Match not found or you are not assigned to score it.'});}
  if(match.status==='finished'){await client.query('ROLLBACK');return res.status(409).json({detail:'Scoring is closed for this match.'});}
  if(match.status!=='live'){await client.query('ROLLBACK');return res.status(409).json({detail:'Start or resume the match before recording a score.'});}
  const next=getScoringPlay(match,team,eventType);
  if(!next){await client.query('ROLLBACK');return res.status(400).json({detail:'That scoring play is not valid for this sport or innings.'});}
  await client.query(`UPDATE kabaddi_matches SET score_a=$1,score_b=$2,wickets_a=$3,wickets_b=$4,balls_a=$5,balls_b=$6,sets_a=$7,sets_b=$8,period=$9,status=$10,active_team=$11,updated_at=NOW() WHERE id=$12`,[
   next.score_a,next.score_b,next.wickets_a,next.wickets_b,next.balls_a,next.balls_b,next.sets_a,next.sets_b,next.period,next.status,next.active_team,id,
  ]);
  const event=(await client.query('INSERT INTO kabaddi_match_events(match_id,team,event_type,points,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id,match_id,team,event_type,points,created_at',[id,team,eventType,next.points,req.user.id])).rows[0];
  await client.query('COMMIT');
  res.status(201).json(event);
  if(match.tournament_id){
   await notifyTournamentFollowers(match.tournament_id,`Live score update: ${match.team_a} ${next.score_a} - ${next.score_b} ${match.team_b}.`,`match:${id}:score:${event.id}`);
   if(next.status==='finished')await notifyTournamentFollowers(match.tournament_id,`Match completed: ${match.team_a} ${next.score_a} - ${next.score_b} ${match.team_b}.`,`match:${id}:completed`);
  }
 }catch(error){try{await client.query('ROLLBACK');}catch(rollbackError){console.error('Failed to roll back live score update.',rollbackError);}throw error;}
 finally{client.release();}
}));
app.post(['/api/live-matches/:id/action','/api/kabaddi/matches/:id/action'],...auth(async(req,res)=>{
 const {id}=req.params,action=clean(req.body.action);
 if(!/^\d+$/.test(id)||!['start','pause','resume','halftime','end_innings','next_turn','finish'].includes(action))return res.status(400).json({detail:'Select a valid match action.'});
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  const match=(await client.query('SELECT * FROM kabaddi_matches WHERE id=$1 FOR UPDATE',[id])).rows[0];
  const allowed=match&&(
   String(match.created_by)===String(req.user.id)||
   isVerificationAdmin(req.user.username)||
   (await client.query('SELECT 1 FROM tournament_match_staff WHERE match_id=$1 AND user_id=$2',[id,req.user.id])).rowCount>0
  );
  if(!allowed){await client.query('ROLLBACK');return res.status(404).json({detail:'Match not found or you are not assigned to manage it.'});}
  let updated;
  if(action==='start'&&match.status==='scheduled'){
   updated=await client.query(`UPDATE kabaddi_matches SET status='live',clock_started_at=CASE WHEN clock_seconds>0 THEN NOW() ELSE NULL END,updated_at=NOW() WHERE id=$1 RETURNING *`,[id]);
  }else if(action==='pause'&&match.status==='live'&&match.clock_seconds>0&&match.clock_started_at){
   updated=await client.query(`UPDATE kabaddi_matches SET clock_seconds=GREATEST(0,clock_seconds-FLOOR(EXTRACT(EPOCH FROM (NOW()-clock_started_at)))::int),clock_started_at=NULL,status='paused',updated_at=NOW() WHERE id=$1 RETURNING *`,[id]);
  }else if(action==='resume'&&['paused','halftime'].includes(match.status)&&match.clock_seconds>0){
   updated=await client.query(`UPDATE kabaddi_matches SET clock_started_at=NOW(),status='live',updated_at=NOW() WHERE id=$1 RETURNING *`,[id]);
  }else if(action==='halftime'&&match.status==='live'&&match.period===1&&['Kabaddi','Football'].includes(match.sport)){
   updated=await client.query(`UPDATE kabaddi_matches SET period=2,clock_seconds=period_minutes*60,clock_started_at=NULL,status='halftime',updated_at=NOW() WHERE id=$1 RETURNING *`,[id]);
  }else if(action==='end_innings'&&getCricketInningsTransition(match,action)){
   const transition=getCricketInningsTransition(match,action);
   updated=await client.query(`UPDATE kabaddi_matches SET period=$1,active_team=$2,status=$3,updated_at=NOW() WHERE id=$4 RETURNING *`,[transition.period,transition.active_team,transition.status,id]);
  }else if(action==='next_turn'&&getKhoKhoTurnTransition(match)){
   const transition=getKhoKhoTurnTransition(match);
   updated=await client.query(`UPDATE kabaddi_matches SET period=$1,active_team=$2,status=$3,clock_seconds=CASE WHEN $3='finished' THEN GREATEST(0,clock_seconds-FLOOR(EXTRACT(EPOCH FROM (NOW()-COALESCE(clock_started_at,NOW()))))::int) ELSE period_minutes*60 END,clock_started_at=CASE WHEN $3='finished' THEN NULL ELSE NOW() END,updated_at=NOW() WHERE id=$4 RETURNING *`,[transition.period,transition.active_team,transition.status,id]);
  }else if(action==='finish'&&match.status!=='finished'){
   updated=await client.query(`UPDATE kabaddi_matches SET clock_seconds=CASE WHEN status='live' THEN GREATEST(0,clock_seconds-FLOOR(EXTRACT(EPOCH FROM (NOW()-clock_started_at)))::int) ELSE clock_seconds END,clock_started_at=NULL,status='finished',updated_at=NOW() WHERE id=$1 RETURNING *`,[id]);
  }else{
   await client.query('ROLLBACK');
   return res.status(409).json({detail:'That action is not available in the current match state.'});
  }
  await client.query('COMMIT');
  res.json({...updated.rows[0],clock_as_of:new Date().toISOString()});
  if(match.tournament_id&&['start','halftime','finish'].includes(action)){
   const label=action==='start'?'Match starting':action==='halftime'?'Half-time':'Match completed';
   await notifyTournamentFollowers(match.tournament_id,`${label}: ${match.team_a} vs ${match.team_b}.`,`match:${id}:${action}`);
  }
 }catch(error){try{await client.query('ROLLBACK');}catch(rollbackError){console.error('Failed to roll back Kabaddi match action.',rollbackError);}throw error;}
 finally{client.release();}
}));
app.patch('/api/live-matches/:id/score',...auth(async(req,res)=>{
 const {id}=req.params,scoreA=Number(req.body.score_a),scoreB=Number(req.body.score_b),reason=clean(req.body.reason);
 if(!/^\d+$/.test(id)||!Number.isInteger(scoreA)||!Number.isInteger(scoreB)||scoreA<0||scoreB<0||scoreA>100000||scoreB>100000||!reason||reason.length>500)return res.status(400).json({detail:'Enter valid non-negative scores and a correction reason (up to 500 characters).'});
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  const match=(await client.query('SELECT * FROM kabaddi_matches WHERE id=$1 FOR UPDATE',[id])).rows[0];
  const allowed=match&&(
   String(match.created_by)===String(req.user.id)||
   isVerificationAdmin(req.user.username)||
   (match.tournament_id&&(await client.query('SELECT 1 FROM tournaments WHERE id=$1 AND organizer_id=$2',[match.tournament_id,req.user.id])).rowCount>0)||
   (await client.query('SELECT 1 FROM tournament_match_staff WHERE match_id=$1 AND user_id=$2',[id,req.user.id])).rowCount>0
  );
  if(!allowed){await client.query('ROLLBACK');return res.status(404).json({detail:'Match not found or you are not authorized to correct it.'});}
  await client.query(`INSERT INTO match_score_corrections(match_id,old_score_a,old_score_b,new_score_a,new_score_b,reason,corrected_by)
  VALUES($1,$2,$3,$4,$5,$6,$7)`,[id,match.score_a,match.score_b,scoreA,scoreB,reason,req.user.id]);
  const updated=await client.query('UPDATE kabaddi_matches SET score_a=$1,score_b=$2,updated_at=NOW() WHERE id=$3 RETURNING *',[scoreA,scoreB,id]);
  await client.query('COMMIT');
  res.json(updated.rows[0]);
  if(match.tournament_id)await notifyTournamentFollowers(match.tournament_id,`Match score corrected: ${match.team_a} ${scoreA} - ${scoreB} ${match.team_b}.`,`match:${id}:correction:${updated.rows[0].updated_at}`);
 }catch(error){try{await client.query('ROLLBACK');}catch(rollbackError){console.error('Failed to roll back score correction.',rollbackError);}throw error;}
 finally{client.release();}
}));
app.patch('/api/me',requireAuth,upload.fields([{name:'photo',maxCount:1},{name:'cover_image',maxCount:1},{name:'certificate',maxCount:1},{name:'achievement_proof',maxCount:1}]),validateUploadedFiles,asyncHandler(async(req,res)=>{
 const d=req.body,uid=req.user.id,pid=await profileId(uid);
 if(d.experience!==undefined&&!validExperience(d.experience))return res.status(400).json({detail:'Experience must be a non-negative whole number.'});
 const userFields=['first_name','last_name'];for(const f of userFields)if(d[f]!==undefined)await query(`UPDATE users SET ${f}=$1 WHERE id=$2`,[clean(d[f]),uid]);
 if(d.date_of_birth!==undefined){const dateOfBirth=clean(d.date_of_birth);if(dateOfBirth){const parsed=new Date(`${dateOfBirth}T00:00:00Z`);if(!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)||Number.isNaN(parsed.valueOf())||parsed.toISOString().slice(0,10)!==dateOfBirth||dateOfBirth>new Date().toISOString().slice(0,10))return res.status(400).json({detail:'Enter a valid date of birth that is not in the future.'});}await query('UPDATE users SET date_of_birth=$1 WHERE id=$2',[dateOfBirth||null,uid]);}
 if(d.marital_status!==undefined){const maritalStatus=clean(d.marital_status);if(maritalStatus&&!['Single','Married','Divorced','Prefer not to share'].includes(maritalStatus))return res.status(400).json({detail:'Select a valid marital status.'});await query('UPDATE users SET marital_status=$1 WHERE id=$2',[maritalStatus||null,uid]);}
 if(d.email!==undefined){const email=clean(d.email).toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return res.status(400).json({detail:'Enter a valid email address.'});if((await query('SELECT 1 FROM users WHERE lower(email)=lower($1) AND id<>$2',[email,uid])).rowCount)return res.status(400).json({detail:'An account with this email address already exists.'});await query('UPDATE users SET email=$1 WHERE id=$2',[email,uid]);}
 const p=(await query('SELECT * FROM profiles WHERE id=$1',[pid])).rows[0];
 const allowed=['phone','location','pincode','bio','interests'];const sets=[],vals=[];for(const f of allowed)if(d[f]!==undefined){if(f==='pincode'&&clean(d[f])&&!/^[1-9][0-9]{5}$/.test(clean(d[f])))return res.status(400).json({pincode:['Enter a valid 6-digit Indian PIN code.']});if(f==='phone'&&d[f]&&!normalizePhone(d[f]))return res.status(400).json({detail:'Enter a 10-digit mobile number starting with 6, 7, 8, or 9; no digit may appear more than 6 times.'});vals.push(f==='phone'?clean(d[f]):clean(d[f]));sets.push(`${f}=$${vals.length}`);}
 if(d.phone!==undefined){vals.push(normalizePhone(d.phone)||null);sets.push(`phone_key=$${vals.length}`);}
 const detailTable=p.role==='coach'?'coach_profiles':p.role==='player'?'player_profiles':null;
 const detail=detailTable?(await query(`SELECT * FROM ${detailTable} WHERE profile_id=$1`,[pid])).rows[0]:null;
 const achievementTitle=clean(d.achievement_title),achievementYear=clean(d.achievement_year);
 if(achievementYear&&(!/^\d{4}$/.test(achievementYear)||Number(achievementYear)<1900||Number(achievementYear)>new Date().getFullYear()))return res.status(400).json({detail:'Enter a valid achievement year.'});
 if(req.files?.achievement_proof?.[0]&&!achievementTitle)return res.status(400).json({detail:'Enter an achievement title to upload its document.'});
 const {references,uploaded}=await uploadAssets({photo:req.files?.photo?.[0],cover_image:req.files?.cover_image?.[0],certificate:p.role==='coach'?req.files?.certificate?.[0]:undefined,achievement_proof:p.role==='player'?req.files?.achievement_proof?.[0]:undefined},uid);
 try {
  if(references.photo){vals.push(references.photo);sets.push(`photo=$${vals.length}`);}
  if(references.cover_image){vals.push(references.cover_image);sets.push(`cover_image=$${vals.length}`);}
  if(sets.length){vals.push(pid);await query(`UPDATE profiles SET ${sets.join(',')} WHERE id=$${vals.length}`,vals);}
  if(detailTable){const fields=detailTable==='coach_profiles'?['age','gender','sport','experience','academy','government_recognition']:['age','gender','sport','experience','level','district','state','ranking','statistics'];const ds=[],dv=[];for(const f of fields)if(d[f]!==undefined){dv.push(f==='age'||f==='experience'?(Number(d[f])||null):clean(d[f]));ds.push(`${f}=$${dv.length}`);}if(detailTable==='coach_profiles'&&references.certificate){dv.push(references.certificate);ds.push(`certificate=$${dv.length}`);dv.push(false);ds.push(`verified=$${dv.length}`);dv.push('pending');ds.push(`verification_status=$${dv.length}`);dv.push('');ds.push(`verification_note=$${dv.length}`);}if(ds.length){dv.push(detail.id);await query(`UPDATE ${detailTable} SET ${ds.join(',')} WHERE id=$${dv.length}`,dv);}}
  if(p.role==='player'&&achievementTitle){const existing=(await query('SELECT id FROM achievements WHERE player_id=$1 ORDER BY created_at,id LIMIT 1',[detail.id])).rows[0];const description=clean(d.achievement_description),year=achievementYear||null,proof=references.achievement_proof;if(existing){const fields=['title=$1','description=$2','year=$3'],params=[achievementTitle,description,year];if(proof){params.push(proof);fields.push(`proof=$${params.length}`);}params.push(existing.id);await query(`UPDATE achievements SET ${fields.join(',')} WHERE id=$${params.length}`,params);}else await query('INSERT INTO achievements(player_id,title,description,year,proof) VALUES($1,$2,$3,$4,$5)',[detail.id,achievementTitle,description,year,proof||'']);if(proof)await query("UPDATE player_profiles SET verified=false,verification_status='pending',verification_note='' WHERE id=$1",[detail.id]);}
 } catch(error) {
  try { await removeStoredAssets(uploaded); } catch(cleanupError) { console.error('Failed to clean up profile uploads.',cleanupError); }
  throw error;
 }
 res.json(await profileData(uid,uid));
}));

// Profile serialization helper for lists.
app.get('/api/users/:username',...auth(async(req,res)=>{const u=await userByName(req.params.username);if(!u)return res.status(404).json({detail:'Not found.'});const p=await profileData(u.id,req.user.id);res.json(p);}));
app.get('/api/users',...auth(async(req,res)=>{
 const q=clean(req.query.q);const r=await query(`SELECT u.id FROM users u JOIN profiles p ON p.user_id=u.id WHERE u.id<>$1 AND ($2='' OR u.username ILIKE '%'||$2||'%' OR u.first_name ILIKE '%'||$2||'%' OR u.last_name ILIKE '%'||$2||'%' OR p.location ILIKE '%'||$2||'%') ORDER BY p.created_at DESC LIMIT 100`,[req.user.id,q]);
 res.json(await Promise.all(r.rows.map(x=>profileData(x.id,req.user.id))));
}));
app.post('/api/users/:username/follow',...auth(async(req,res)=>{
 const u=await userByName(req.params.username);if(!u)return res.status(404).json({detail:'Not found.'});if(u.id===req.user.id)return res.status(400).json({detail:'You cannot follow yourself.'});
 const found=await query('SELECT id FROM follows WHERE follower_id=$1 AND following_id=$2',[req.user.id,u.id]);
 let following;
 if(found.rowCount){await query('DELETE FROM follows WHERE id=$1',[found.rows[0].id]);following=false;}
 else{await query('INSERT INTO follows(follower_id,following_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[req.user.id,u.id]);following=true;await notify(u.id,`${req.user.username} started following you.`,`/users/${req.user.username}`);}
 const counts=await query(`SELECT (SELECT COUNT(*) FROM follows WHERE following_id=$1) followers_count,
 (SELECT COUNT(*) FROM follows WHERE follower_id=$1) following_count`,[u.id]);
 res.json({following,followers_count:Number(counts.rows[0].followers_count),following_count:Number(counts.rows[0].following_count)});
}));
app.get('/api/connections',...auth(async(req,res)=>{const r=await query('SELECT following_id id FROM follows WHERE follower_id=$1',[req.user.id]);res.json(await Promise.all(r.rows.map(x=>profileData(x.id,req.user.id))));}));
app.get('/api/followers',...auth(async(req,res)=>{const r=await query('SELECT follower_id id FROM follows WHERE following_id=$1',[req.user.id]);res.json(await Promise.all(r.rows.map(x=>profileData(x.id,req.user.id))));}));

// Opportunities
app.get('/api/opportunities',...auth(async(req,res)=>{
 let sql=`SELECT o.*,cp.verified,u.username,u.first_name,u.last_name,(SELECT COUNT(*) FROM opportunity_applications a WHERE a.opportunity_id=o.id) application_count,
 EXISTS(SELECT 1 FROM opportunity_applications a JOIN player_profiles pp ON pp.id=a.player_id WHERE a.opportunity_id=o.id AND pp.profile_id=(SELECT id FROM profiles WHERE user_id=$1)) applied
 FROM opportunities o JOIN coach_profiles cp ON cp.id=o.coach_id JOIN profiles p ON p.id=cp.profile_id JOIN users u ON u.id=p.user_id WHERE o.active=true`;
 const vals=[req.user.id];for(const k of ['sport','location'])if(req.query[k]){vals.push(`%${req.query[k]}%`);sql+=` AND o.${k} ILIKE $${vals.length}`;}
 if(req.query.q){vals.push(`%${req.query.q}%`);sql+=` AND (o.title ILIKE $${vals.length} OR o.description ILIKE $${vals.length} OR o.sport ILIKE $${vals.length} OR o.location ILIKE $${vals.length} OR o.eligibility ILIKE $${vals.length})`;}
 if(req.query.coach){vals.push(clean(req.query.coach));sql+=` AND u.username=$${vals.length}`;}
 sql+=' ORDER BY o.created_at DESC';const r=await query(sql,vals);res.json(r.rows.map(o=>({...o,event_date:formatDate(o.event_date),event_end_date:formatDate(o.event_end_date),last_date:formatDate(o.last_date),image:resolveMediaReference(o.image),coach_name:`${o.first_name||''} ${o.last_name||''}`.trim()||o.username,coach_verified:o.verified})));
}));
app.post('/api/opportunities',...auth(upload.single('image')),validateUploadedFiles,asyncHandler(async(req,res)=>{
 const cp=(await query('SELECT id FROM coach_profiles WHERE profile_id=(SELECT id FROM profiles WHERE user_id=$1)',[req.user.id])).rows[0];if(!cp)return res.status(403).json({detail:'Only coaches can create opportunities.'});
 const d=req.body,eventDate=clean(d.event_date),eventEndDate=clean(d.event_end_date||d.event_date),lastDate=clean(d.last_date);
 if(!d.title||!d.description||!d.sport||!d.location||!eventDate||!lastDate)return res.status(400).json({detail:'Please provide all required opportunity fields.'});
 if(!validISODate(eventDate)||!validISODate(eventEndDate)||!validISODate(lastDate))return res.status(400).json({detail:'Please provide valid event and application dates.'});
 if(eventEndDate<eventDate)return res.status(400).json({detail:'The tournament end date cannot be before its start date.'});
 const {references,uploaded}=await uploadAssets({image:req.file},req.user.id);
 try {
  const r=await query(`INSERT INTO opportunities(coach_id,title,description,sport,location,event_date,event_end_date,last_date,eligibility,slots,image) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,[cp.id,d.title,d.description,d.sport,d.location,eventDate,eventEndDate,lastDate,d.eligibility||'',Number(d.slots)||20,references.image||'']);
  res.status(201).json({...r.rows[0],event_date:formatDate(r.rows[0].event_date),event_end_date:formatDate(r.rows[0].event_end_date),last_date:formatDate(r.rows[0].last_date),image:resolveMediaReference(r.rows[0].image)});
 } catch(error) {
  try { await removeStoredAssets(uploaded); } catch(cleanupError) { console.error('Failed to clean up opportunity uploads.',cleanupError); }
  throw error;
 }
}));
app.get('/api/opportunities/:id',...auth(async(req,res)=>{const r=await query(`SELECT o.*,cp.verified,u.username,(SELECT COUNT(*) FROM opportunity_applications a WHERE a.opportunity_id=o.id) application_count FROM opportunities o JOIN coach_profiles cp ON cp.id=o.coach_id JOIN profiles p ON p.id=cp.profile_id JOIN users u ON u.id=p.user_id WHERE o.id=$1`,[req.params.id]);if(!r.rowCount)return res.status(404).json({detail:'Not found.'});res.json({...r.rows[0],event_date:formatDate(r.rows[0].event_date),event_end_date:formatDate(r.rows[0].event_end_date),last_date:formatDate(r.rows[0].last_date),image:resolveMediaReference(r.rows[0].image)});}));
app.post('/api/opportunities/:id',...auth(async(req,res)=>{
 const d=req.body;const pp=(await query('SELECT id FROM player_profiles WHERE profile_id=(SELECT id FROM profiles WHERE user_id=$1)',[req.user.id])).rows[0];if(!pp)return res.status(403).json({detail:'Only players can apply.'});
 const o=(await query('SELECT * FROM opportunities WHERE id=$1 AND active=true',[req.params.id])).rows[0];if(!o)return res.status(404).json({detail:'Opportunity not found.'});
 try{const r=await query('INSERT INTO opportunity_applications(opportunity_id,player_id,message) VALUES($1,$2,$3) RETURNING *',[o.id,pp.id,d.message||'']);await notify((await query('SELECT p.user_id FROM coach_profiles cp JOIN profiles p ON p.id=cp.profile_id WHERE cp.id=$1',[o.coach_id])).rows[0].user_id,`${req.user.username} applied for ${o.title}.`,`/opportunities/${o.id}`);res.status(201).json(r.rows[0]);}catch(e){if(e.code==='23505')return res.status(400).json({detail:'You have already applied.'});throw e;}
}));

// Posts, feed, comments, likes
app.get('/api/posts',...auth(async(req,res)=>{
 const vals=[];let sql='SELECT p.id FROM posts p';if(req.query.author){vals.push(req.query.author);sql+=' JOIN users u ON u.id=p.author_id WHERE u.username=$1';}sql+=' ORDER BY p.created_at DESC,p.id DESC LIMIT 100';const r=await query(sql,vals);res.json(await Promise.all(r.rows.map(x=>postData(x.id,req.user.id))));
}));
app.post('/api/posts',...auth(upload.single('image')),validateUploadedFiles,asyncHandler(async(req,res)=>{
 const d=req.body; if(!clean(d.content))return res.status(400).json({detail:'Post content is required.'});
 const {references,uploaded}=await uploadAssets({image:req.file},req.user.id);
 let postId;
 try { const r=await query('INSERT INTO posts(author_id,content,image,post_type,sport) VALUES($1,$2,$3,$4,$5) RETURNING id',[req.user.id,d.content,references.image||'',d.post_type||'discussion',d.sport||'']);postId=r.rows[0].id; }
 catch(error) { try { await removeStoredAssets(uploaded); } catch(cleanupError) { console.error('Failed to clean up post upload.',cleanupError); } throw error; }
 res.status(201).json(await postData(postId,req.user.id));
}));
app.delete('/api/posts/:id',...auth(async(req,res)=>{
 const client=await pool.connect();let transactionStarted=false,committed=false;
 try{
  await client.query('BEGIN');transactionStarted=true;
  const post=await client.query('SELECT id FROM posts WHERE id=$1 AND author_id=$2 FOR UPDATE',[req.params.id,req.user.id]);
  if(!post.rowCount){await client.query('ROLLBACK');transactionStarted=false;return res.status(404).json({detail:'Post not found or not yours.'});}
  await client.query('DELETE FROM comments WHERE post_id=$1',[req.params.id]);
  await client.query('DELETE FROM likes WHERE post_id=$1',[req.params.id]);
  await client.query('DELETE FROM notifications WHERE link=$1',[`/posts/${req.params.id}`]);
  await client.query('DELETE FROM posts WHERE id=$1',[req.params.id]);
  await client.query('COMMIT');committed=true;
  res.status(204).end();
 }catch(error){
  if(!committed&&transactionStarted){try{await client.query('ROLLBACK');}catch(rollbackError){console.error('Failed to roll back post deletion.',rollbackError);}}
  throw error;
 }finally{client.release();}
}));
app.post('/api/posts/:id/repost',...auth(async(req,res)=>{
 const post=(await query('SELECT author_id FROM posts WHERE id=$1',[req.params.id])).rows[0];if(!post)return res.status(404).json({detail:'Post not found.'});
 if(String(post.author_id)===String(req.user.id))return res.status(400).json({detail:'You cannot repost your own post.'});
 const inserted=await query('INSERT INTO post_reposts(post_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id',[req.params.id,req.user.id]);
 if(inserted.rowCount)await notify(post.author_id,`${req.user.username} reposted your post.`,`/posts/${req.params.id}`);
 const count=await query('SELECT COUNT(*) AS count FROM post_reposts WHERE post_id=$1',[req.params.id]);
 res.status(inserted.rowCount?201:200).json({reposted:true,count:Number(count.rows[0].count)});
}));
app.delete('/api/posts/:id/repost',...auth(async(req,res)=>{
 const post=(await query('SELECT id FROM posts WHERE id=$1',[req.params.id])).rows[0];if(!post)return res.status(404).json({detail:'Post not found.'});
 await query('DELETE FROM post_reposts WHERE post_id=$1 AND user_id=$2',[req.params.id,req.user.id]);
 const count=await query('SELECT COUNT(*) AS count FROM post_reposts WHERE post_id=$1',[req.params.id]);
 res.json({reposted:false,count:Number(count.rows[0].count)});
}));
app.post('/api/posts/:id/like',...auth(async(req,res)=>{
 const post=(await query('SELECT author_id FROM posts WHERE id=$1',[req.params.id])).rows[0];if(!post)return res.status(404).json({detail:'Post not found.'});
 const found=await query('SELECT id FROM likes WHERE post_id=$1 AND user_id=$2',[req.params.id,req.user.id]);let liked;
 if(found.rowCount){await query('DELETE FROM likes WHERE id=$1',[found.rows[0].id]);liked=false;}
 else{await query('INSERT INTO likes(post_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[req.params.id,req.user.id]);liked=true;if(post.author_id!==req.user.id)await notify(post.author_id,`${req.user.username} liked your post.`,`/posts/${req.params.id}`);}
 const count=await query('SELECT COUNT(*) AS count FROM likes WHERE post_id=$1',[req.params.id]);res.json({liked,count:Number(count.rows[0].count)});
}));
app.get('/api/posts/:id/comments',...auth(async(req,res)=>{const r=await query(`SELECT c.*,u.username,u.first_name,u.last_name,p.photo FROM comments c JOIN users u ON u.id=c.user_id LEFT JOIN profiles p ON p.user_id=u.id WHERE c.post_id=$1 ORDER BY c.created_at`,[req.params.id]);res.json(r.rows.map(c=>({...c,user:{id:c.user_id,username:c.username,first_name:c.first_name,last_name:c.last_name,photo:c.photo}})));}));
app.post('/api/posts/:id/comments',...auth(async(req,res)=>{if(!clean(req.body.text))return res.status(400).json({detail:'Comment text is required.'});const r=await query('INSERT INTO comments(post_id,user_id,text) VALUES($1,$2,$3) RETURNING *',[req.params.id,req.user.id,req.body.text]);const author=(await query('SELECT author_id FROM posts WHERE id=$1',[req.params.id])).rows[0]?.author_id;if(author&&author!==req.user.id)await notify(author,`${req.user.username} commented on your post.`,`/posts/${req.params.id}`);res.status(201).json({...r.rows[0],user:await mini(req.user.id)});}));
app.get('/api/feed',...auth(async(req,res)=>{
 const page=Math.max(Math.floor(Number(req.query.page)||1),1),limit=Math.min(Math.max(Math.floor(Number(req.query.limit)||10),1),50),offset=(page-1)*limit;
 const source=clean(req.query.source||'all').toLowerCase();
 if(!['all','interest','nearby','connections'].includes(source))return res.status(400).json({detail:'Invalid feed source.'});
 const profile=(await query(`SELECT p.pincode,p.location,p.interests,cp.sport AS coach_sport,
 pp.sport AS player_sport,pp.district,pp.state
 FROM profiles p LEFT JOIN coach_profiles cp ON cp.profile_id=p.id LEFT JOIN player_profiles pp ON pp.profile_id=p.id
 WHERE p.user_id=$1`,[req.user.id])).rows[0];
 if(!profile)return res.status(404).json({detail:'Profile not found.'});

 const sports=[...new Set([...(profile.interests||'').split(',').map(s=>s.trim().toLowerCase()),profile.coach_sport?.trim().toLowerCase(),profile.player_sport?.trim().toLowerCase()].filter(Boolean))];
 const reason=source==='interest'?"'interest'::text":source==='nearby'?"'nearby'::text":'NULL::text';
 const feedItems=`feed_items AS (
  SELECT 'post-' || p.id::text AS feed_item_id,p.id,p.author_id AS activity_user_id,p.created_at AS activity_at,NULL::bigint AS reposted_by_id FROM posts p
  UNION ALL
  SELECT 'repost-' || r.id::text AS feed_item_id,r.post_id AS id,r.user_id AS activity_user_id,r.created_at AS activity_at,r.user_id AS reposted_by_id FROM post_reposts r
 )`;
 let sql=`WITH ${feedItems}
  SELECT fi.id,fi.feed_item_id,fi.reposted_by_id,${reason} AS reason
  FROM feed_items fi JOIN posts p ON p.id=fi.id JOIN users u ON u.id=fi.activity_user_id
  JOIN users post_author ON post_author.id=p.author_id AND post_author.is_active=true WHERE u.is_active=true`;
 const values=[];
 let nearbyPriority=false;
 if(source==='interest'){
  if(!sports.length)sql+=' AND false';
  else{values.push(sports);sql+=` AND lower(trim(p.sport))=ANY($${values.length}::text[])`;}
 }else if(source==='nearby'){
  const matches=[],priorities=[];
  if(profile.pincode){values.push(profile.pincode);const match=`ap.pincode=$${values.length}`;matches.push(match);priorities.push(`WHEN ${match} THEN 0`);}
  if(profile.location?.trim()){values.push(profile.location.trim());const match=`lower(trim(ap.location))=lower(trim($${values.length}))`;matches.push(match);priorities.push(`WHEN ${match} THEN 1`);}
  if(profile.district?.trim()){values.push(profile.district.trim());const match=`lower(trim(app.district))=lower(trim($${values.length}))`;matches.push(match);priorities.push(`WHEN ${match} THEN 2`);}
  if(profile.state?.trim()){values.push(profile.state.trim());const match=`lower(trim(app.state))=lower(trim($${values.length}))`;matches.push(match);priorities.push(`WHEN ${match} THEN 3`);}
  if(!matches.length)sql+=' AND false';
  else{
   nearbyPriority=true;
   sql=`WITH ${feedItems}
    SELECT fi.id,fi.feed_item_id,fi.reposted_by_id,'nearby'::text AS reason,CASE ${priorities.join(' ')} ELSE 4 END AS location_priority
    FROM feed_items fi JOIN posts p ON p.id=fi.id JOIN users u ON u.id=fi.activity_user_id
    JOIN users post_author ON post_author.id=p.author_id AND post_author.is_active=true
    JOIN profiles ap ON ap.user_id=fi.activity_user_id LEFT JOIN player_profiles app ON app.profile_id=ap.id
    WHERE u.is_active=true AND (${matches.join(' OR ')})`;
  }
 }else if(source==='connections'){
  values.push(req.user.id);
  sql=`WITH ${feedItems},connection_counts AS (
   SELECT user_id,COUNT(*) AS connection_count FROM (
    SELECT follower_id AS user_id,following_id AS connection_id FROM follows
    UNION SELECT following_id AS user_id,follower_id AS connection_id FROM follows
   ) edges GROUP BY user_id
  )
   SELECT fi.id,fi.feed_item_id,fi.reposted_by_id,'connection'::text AS reason,COALESCE(cc.connection_count,0) AS connection_count,
   CASE pr.role WHEN 'coach' THEN 0 WHEN 'player' THEN 1 ELSE 2 END AS role_priority
   FROM feed_items fi JOIN posts p ON p.id=fi.id JOIN users u ON u.id=fi.activity_user_id
   JOIN users post_author ON post_author.id=p.author_id AND post_author.is_active=true
   LEFT JOIN profiles pr ON pr.user_id=fi.activity_user_id
   LEFT JOIN connection_counts cc ON cc.user_id=fi.activity_user_id
   WHERE u.is_active=true AND EXISTS(SELECT 1 FROM follows mine WHERE mine.follower_id=$1 AND mine.following_id=fi.activity_user_id)`;
 }
 sql+=source==='connections'
  ?' ORDER BY connection_count DESC,role_priority ASC,fi.activity_at DESC,p.id DESC,fi.feed_item_id DESC'
  :nearbyPriority?' ORDER BY location_priority ASC,fi.activity_at DESC,p.id DESC,fi.feed_item_id DESC'
  :' ORDER BY fi.activity_at DESC,p.id DESC,fi.feed_item_id DESC';
 values.push(limit+1,offset);
 sql+=` LIMIT $${values.length-1} OFFSET $${values.length}`;
 const r=await query(sql,values),hasNext=r.rows.length>limit,rows=r.rows.slice(0,limit);
 const results=await Promise.all(rows.map(async row=>({
  ...await postData(row.id,req.user.id),feed_item_id:row.feed_item_id,
  reposted_by:row.reposted_by_id?await userMini(row.reposted_by_id):null,
  reasons:row.reason?[row.reason]:[],
 })));
 const notice=source==='interest'&&!sports.length?'Select at least one sport in your profile to personalize this feed.':
  source==='nearby'&&!nearbyPriority?'Add your PIN code, location, district, or state to find nearby posts.':'';
 res.json({results,page,has_next:hasNext,has_more:hasNext,fallback:source==='all'&&(!sports.length||!(profile.pincode||profile.location?.trim())),notice});
}));

// Dashboard and local hub
app.get('/api/dashboard',...auth(async(req,res)=>{
 const p=(await query('SELECT * FROM profiles WHERE user_id=$1',[req.user.id])).rows[0];const opp=await query('SELECT * FROM opportunities WHERE active=true AND last_date>=CURRENT_DATE ORDER BY event_date LIMIT 6');
 let news=await query(`SELECT * FROM news WHERE active=true AND (pincode=$1 OR (pincode='' AND (location ILIKE $2 OR location=''))) ORDER BY published_at DESC LIMIT 6`,[p.pincode,`%${req.query.location||p.location}%`]);
 const posts=await query('SELECT id FROM posts ORDER BY created_at DESC LIMIT 10');res.json({opportunities:opp.rows.map(o=>({...o,event_date:formatDate(o.event_date),event_end_date:formatDate(o.event_end_date),last_date:formatDate(o.last_date),image:resolveMediaReference(o.image)})),news:news.rows,posts:await Promise.all(posts.rows.map(x=>postData(x.id,req.user.id)))});
}));
app.get('/api/local-hub',...auth(async(req,res)=>{
 const p=(await query('SELECT * FROM profiles WHERE user_id=$1',[req.user.id])).rows[0];const posts=await query(`SELECT p.id FROM posts p JOIN users u ON u.id=p.author_id JOIN profiles pr ON pr.user_id=u.id WHERE pr.pincode=$1 OR (pr.pincode='' AND pr.location ILIKE $2) ORDER BY p.created_at DESC LIMIT 30`,[p.pincode,`%${p.location}%`]);
 const opp=await query('SELECT * FROM opportunities WHERE active=true AND location ILIKE $1 ORDER BY created_at DESC LIMIT 20',[`%${p.location}%`]);res.json({posts:await Promise.all(posts.rows.map(x=>postData(x.id,req.user.id))),opportunities:opp.rows.map(o=>({...o,event_date:formatDate(o.event_date),event_end_date:formatDate(o.event_end_date),last_date:formatDate(o.last_date),image:resolveMediaReference(o.image)}))});
}));

// News, notifications, search
app.get('/api/news',publicAsync(async(req,res)=>{const vals=[];let sql='SELECT * FROM news WHERE active=true';if(req.query.location){vals.push(`%${req.query.location}%`);sql+=` AND location ILIKE $${vals.length}`;}if(req.query.sport){vals.push(`%${req.query.sport}%`);sql+=` AND sport ILIKE $${vals.length}`;}sql+=' ORDER BY featured DESC,published_at DESC LIMIT 100';res.json((await query(sql,vals)).rows);}));
app.get('/api/notifications',...auth(async(req,res)=>res.json((await query('SELECT * FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50',[req.user.id])).rows)));
app.post('/api/notifications',...auth(async(req,res)=>{await query('UPDATE notifications SET read=true WHERE user_id=$1',[req.user.id]);res.json({success:true});}));
app.get('/api/search',...auth(async(req,res)=>{
 const q=clean(req.query.q);if(!q)return res.json({users:[],opportunities:[],news:[]});const like=`%${q}%`;
 const us=await query(`SELECT u.id FROM users u WHERE u.username ILIKE $1 OR u.first_name ILIKE $1 OR u.last_name ILIKE $1 LIMIT 20`,[like]);
 const op=await query('SELECT * FROM opportunities WHERE active=true AND (title ILIKE $1 OR description ILIKE $1 OR sport ILIKE $1 OR location ILIKE $1) LIMIT 20',[like]);
 const nw=await query('SELECT * FROM news WHERE active=true AND (title ILIKE $1 OR summary ILIKE $1 OR location ILIKE $1) LIMIT 20',[like]);
 res.json({users:await Promise.all(us.rows.map(x=>profileData(x.id,req.user.id))),opportunities:op.rows.map(o=>({...o,event_date:formatDate(o.event_date),event_end_date:formatDate(o.event_end_date),last_date:formatDate(o.last_date),image:resolveMediaReference(o.image)})),news:nw.rows});
}));

// Direct messaging / conversations
app.get('/api/conversations',...auth(async(req,res)=>{
 const r=await query('SELECT * FROM conversations WHERE user1_id=$1 OR user2_id=$1 ORDER BY updated_at DESC',[req.user.id]);const out=[];
 for(const c of r.rows){const other=c.user1_id===req.user.id?c.user2_id:c.user1_id;const last=(await query('SELECT * FROM messages WHERE conversation_id=$1 ORDER BY created_at DESC LIMIT 1',[c.id])).rows[0];out.push({...c,other_user:await mini(other),last_message:last||null});}res.json(out);
}));
app.get('/api/conversations/:id/messages',...auth(async(req,res)=>{
 const c=(await query('SELECT * FROM conversations WHERE id=$1',[req.params.id])).rows[0];if(!c)return res.status(404).json({detail:'Conversation not found.'});if(![c.user1_id,c.user2_id].includes(req.user.id))return res.status(403).json({detail:'Forbidden'});
 const r=await query('SELECT * FROM messages WHERE conversation_id=$1 ORDER BY created_at',[c.id]);await query('UPDATE messages SET read=true WHERE conversation_id=$1 AND sender_id<>$2',[c.id,req.user.id]);res.json(await Promise.all(r.rows.map(async m=>({...m,sender:await mini(m.sender_id)}))));
}));
app.post('/api/conversations/:id/messages',...auth(async(req,res)=>{
 const c=(await query('SELECT * FROM conversations WHERE id=$1',[req.params.id])).rows[0];if(!c)return res.status(404).json({detail:'Conversation not found.'});if(![c.user1_id,c.user2_id].includes(req.user.id))return res.status(403).json({detail:'Forbidden'});if(!clean(req.body.text))return res.status(400).json({detail:'Message text is required.'});
 const r=await query('INSERT INTO messages(conversation_id,sender_id,text) VALUES($1,$2,$3) RETURNING *',[c.id,req.user.id,req.body.text]);await query('UPDATE conversations SET updated_at=NOW() WHERE id=$1',[c.id]);const other=c.user1_id===req.user.id?c.user2_id:c.user1_id;await notify(other,`New message from ${req.user.username}.`,`/messages/${c.id}`);res.status(201).json({...r.rows[0],sender:await mini(req.user.id)});
}));
app.post('/api/conversations',...auth(async(req,res)=>{
 const target=Number(req.body.user_id);if(!target||target===req.user.id)return res.status(400).json({detail:'Valid user_id is required.'});if(!(await query('SELECT 1 FROM users WHERE id=$1',[target])).rowCount)return res.status(404).json({detail:'User not found.'});
 const a=Math.min(target,req.user.id),b=Math.max(target,req.user.id);const r=await query('INSERT INTO conversations(user1_id,user2_id) VALUES($1,$2) ON CONFLICT(user1_id,user2_id) DO UPDATE SET updated_at=NOW() RETURNING *',[a,b]);res.status(201).json(r.rows[0]);
}));
// React SPA fallback
app.get('*', (req, res, next) => {
  if (
    req.path.startsWith('/api/') ||
    req.path.startsWith('/media/') ||
    req.path === '/health'
  ) {
    return next();
  }

  res.sendFile(path.join(frontendDist, 'index.html'));
});
app.use((err,req,res,next)=>{console.error(err);if(res.headersSent)return next(err);if(err instanceof UploadError)return res.status(err.status).json({detail:err.message});if(err instanceof multer.MulterError){const detail=err.code==='LIMIT_FILE_SIZE'?'Uploaded files must not exceed 5 MB.':err.message;return res.status(400).json({detail});}if(err.code==='23505')return res.status(400).json({detail:'A record with these details already exists.'});if(err.code==='23503')return res.status(400).json({detail:'Referenced record does not exist.'});res.status(500).json({detail:process.env.NODE_ENV==='production'?'Internal server error.':err.message});});
const port=process.env.PORT||5000;
await initDb();
app.listen(port,()=>console.log(`AthleNet Node API running on http://localhost:${port}`));

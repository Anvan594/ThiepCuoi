require('dotenv').config();
const express = require('express');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const { Pool } = require('pg');
const crypto = require('crypto');
const path = require('path');

const app = express();
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_URL && process.env.DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false } });
const PORT = process.env.PORT || 3000;
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

app.set('trust proxy', 1);
app.use(express.json({ limit: '30kb' }));
app.use(session({
  store: new PgSession({ pool, createTableIfMissing: true }),
  secret: process.env.SESSION_SECRET || 'please-change-this-secret-before-deploying',
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 8 * 60 * 60 * 1000 }
}));
app.use(express.static(path.join(__dirname, 'public')));

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS invitations (
      id BIGSERIAL PRIMARY KEY,
      token VARCHAR(40) UNIQUE NOT NULL,
      guest_name VARCHAR(120) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS comments (
      id BIGSERIAL PRIMARY KEY,
      invitation_id BIGINT REFERENCES invitations(id) ON DELETE SET NULL,
      guest_name VARCHAR(120) NOT NULL,
      message VARCHAR(1000) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS rsvps (
      id BIGSERIAL PRIMARY KEY,
      invitation_id BIGINT REFERENCES invitations(id) ON DELETE SET NULL,
      guest_name VARCHAR(120) NOT NULL,
      phone VARCHAR(40),
      attend VARCHAR(100) NOT NULL,
      guests VARCHAR(30),
      message VARCHAR(1000),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS comments_created_at_idx ON comments(created_at DESC);
    CREATE INDEX IF NOT EXISTS rsvps_created_at_idx ON rsvps(created_at DESC);
  `);
}
function adminOnly(req,res,next){ if(req.session && req.session.isAdmin) return next(); return res.status(401).json({error:'Vui lòng đăng nhập quản trị.'}); }
function clean(v,max=500){return String(v||'').trim().slice(0,max);}
async function invitationByToken(token){
  if(!token) return null;
  const {rows}=await pool.query('SELECT id,token,guest_name FROM invitations WHERE token=$1',[token]);
  return rows[0]||null;
}

app.get('/api/health',(req,res)=>res.json({ok:true}));
app.get('/api/invitation',async(req,res)=>{
  try{
    const invitation=await invitationByToken(clean(req.query.to,40));
    if(!invitation)return res.status(404).json({error:'Không tìm thấy thiệp mời.'});
    res.json({invitation:{name:invitation.guest_name}});
  }catch(e){console.error(e);res.status(500).json({error:'Lỗi máy chủ.'});}
});
app.get('/api/comments',async(req,res)=>{
  try{
    const {rows}=await pool.query(`SELECT guest_name AS name,message,created_at AS "createdAt" FROM comments ORDER BY created_at ASC LIMIT 300`);
    res.json({comments:rows});
  }catch(e){console.error(e);res.status(500).json({error:'Không tải được lời chúc.'});}
});
app.post('/api/comments',async(req,res)=>{
  try{
    const name=clean(req.body.name,120),message=clean(req.body.message,1000),token=clean(req.body.invitationToken,40);
    if(!name||!message)return res.status(400).json({error:'Vui lòng nhập tên và lời chúc.'});
    const invitation=await invitationByToken(token);
    if(token&&!invitation)return res.status(400).json({error:'Đường link thiệp mời không hợp lệ.'});
    const {rows}=await pool.query(`INSERT INTO comments(invitation_id,guest_name,message) VALUES($1,$2,$3) RETURNING guest_name AS name,message,created_at AS "createdAt"`,[invitation?.id||null,name,message]);
    res.json({comment:rows[0]});
  }catch(e){console.error(e);res.status(500).json({error:'Không gửi được lời chúc.'});}
});
app.post('/api/rsvps',async(req,res)=>{
  try{
    const name=clean(req.body.name,120),phone=clean(req.body.phone,40),attend=clean(req.body.attend,100),guests=clean(req.body.guests,30),message=clean(req.body.message,1000),token=clean(req.body.invitationToken,40);
    if(!name||!attend)return res.status(400).json({error:'Vui lòng nhập tên và chọn xác nhận tham dự.'});
    const invitation=await invitationByToken(token);
    if(token&&!invitation)return res.status(400).json({error:'Đường link thiệp mời không hợp lệ.'});
    await pool.query(`INSERT INTO rsvps(invitation_id,guest_name,phone,attend,guests,message) VALUES($1,$2,$3,$4,$5,$6)`,[invitation?.id||null,name,phone,attend,guests,message]);
    res.json({ok:true});
  }catch(e){console.error(e);res.status(500).json({error:'Không lưu được xác nhận.'});}
});

// Admin authentication
app.post('/api/admin/login',(req,res)=>{
  const user=clean(req.body.username,100),pass=String(req.body.password||'');
  if(!ADMIN_PASSWORD)return res.status(500).json({error:'Chưa cấu hình ADMIN_PASSWORD trên máy chủ.'});
  const a=Buffer.from(user),b=Buffer.from(ADMIN_USER),c=Buffer.from(pass),d=Buffer.from(ADMIN_PASSWORD);
  const userOk=a.length===b.length&&crypto.timingSafeEqual(a,b);
  const passOk=c.length===d.length&&crypto.timingSafeEqual(c,d);
  if(!userOk||!passOk)return res.status(401).json({error:'Sai tài khoản hoặc mật khẩu.'});
  req.session.isAdmin=true;res.json({ok:true});
});
app.post('/api/admin/logout',(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get('/api/admin/me',(req,res)=>res.json({loggedIn:!!req.session?.isAdmin}));
app.get('/api/admin/dashboard',adminOnly,async(req,res)=>{
  try{
    const [inv,c,r]=await Promise.all([
      pool.query(`SELECT i.id,i.token,i.guest_name AS name,i.created_at AS "createdAt", (SELECT COUNT(*) FROM rsvps x WHERE x.invitation_id=i.id) AS rsvp_count FROM invitations i ORDER BY i.created_at DESC`),
      pool.query(`SELECT id,guest_name AS name,phone,attend,guests,message,created_at AS "createdAt" FROM rsvps ORDER BY created_at DESC`),
      pool.query(`SELECT id,guest_name AS name,message,created_at AS "createdAt" FROM comments ORDER BY created_at DESC`)
    ]);
    res.json({invitations:inv.rows,rsvps:r.rows,comments:c.rows});
  }catch(e){console.error(e);res.status(500).json({error:'Không tải được dữ liệu quản trị.'});}
});
app.post('/api/admin/invitations',adminOnly,async(req,res)=>{
  try{
    const name=clean(req.body.name,120);
    if(!name)return res.status(400).json({error:'Vui lòng nhập tên khách mời.'});
    const token=crypto.randomBytes(12).toString('hex');
    const {rows}=await pool.query(`INSERT INTO invitations(token,guest_name) VALUES($1,$2) RETURNING id,token,guest_name AS name,created_at AS "createdAt"`,[token,name]);
    res.json({invitation:rows[0]});
  }catch(e){console.error(e);res.status(500).json({error:'Không tạo được đường link.'});}
});
app.delete('/api/admin/invitations/:id',adminOnly,async(req,res)=>{
  try{await pool.query('DELETE FROM invitations WHERE id=$1',[req.params.id]);res.json({ok:true});}
  catch(e){console.error(e);res.status(500).json({error:'Không xóa được thiệp.'});}
});
app.delete('/api/admin/comments/:id',adminOnly,async(req,res)=>{
  try{await pool.query('DELETE FROM comments WHERE id=$1',[req.params.id]);res.json({ok:true});}
  catch(e){console.error(e);res.status(500).json({error:'Không xóa được lời chúc.'});}
});
app.delete('/api/admin/rsvps/:id',adminOnly,async(req,res)=>{
  try{await pool.query('DELETE FROM rsvps WHERE id=$1',[req.params.id]);res.json({ok:true});}
  catch(e){console.error(e);res.status(500).json({error:'Không xóa được xác nhận.'});}
});

app.get('/admin',(req,res)=>res.sendFile(path.join(__dirname,'public','admin.html')));
initDb().then(()=>app.listen(PORT,()=>console.log(`Wedding site listening on ${PORT}`))).catch(err=>{console.error('Database init failed',err);process.exit(1);});

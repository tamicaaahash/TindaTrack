const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');
const ROOT = __dirname, DATA_DIR = path.resolve(process.env.DATA_DIR || ROOT), DB = path.join(DATA_DIR, 'data.json');
const PORT = process.env.PORT || 3000;
const IS_PRODUCTION = process.env.NODE_ENV !== 'development';
const seed = () => ({ users: [], stores: {}, orders: [] });
fs.mkdirSync(DATA_DIR, { recursive: true });
function db(){ try{return JSON.parse(fs.readFileSync(DB,'utf8'));}catch(e){if(e.code==='ENOENT')return seed();throw e;} }
function save(x){const temp=DB+'.tmp';fs.writeFileSync(temp,JSON.stringify(x,null,2));fs.renameSync(temp,DB);}
function hash(p,s=crypto.randomBytes(16).toString('hex')){return {salt:s,hash:crypto.scryptSync(p,s,64).toString('hex')};}
function send(res,status,obj){res.writeHead(status,{'Content-Type':'application/json','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'strict-origin-when-cross-origin'});res.end(JSON.stringify(obj));}
function body(req){return new Promise((resolve,reject)=>{let s='';req.on('data',c=>{s+=c;if(s.length>1024*1024){reject(Error('Request body too large'));req.destroy();}});req.on('end',()=>{try{resolve(s?JSON.parse(s):{});}catch{reject(Error('Invalid JSON'));}});});}
function token(){return crypto.randomBytes(32).toString('hex');}
function auth(req){const t=(req.headers.authorization||'').replace(/^Bearer\s+/i,'');const d=db();const u=d.users.find(x=>x.token===t);return u?{user:u,data:d}:null;}
function defaultProducts(){return [
 ['Piattos Cheese','Junk Food',22,30,'https://images.unsplash.com/photo-1621939514649-280e2aa2f736?w=500'],['Oishi Prawn Crackers','Junk Food',10,40,'https://images.unsplash.com/photo-1566478989037-eec170784d0b?w=500'],['Cream-O Cookies','Biscuits',8,35,'https://images.unsplash.com/photo-1499636136210-6f4ee915583e?w=500'],['Lucky Me Pancit Canton','Noodles',15,50,'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?w=500'],['Canned Sardines','Canned Goods',25,24,'https://images.unsplash.com/photo-1584269600464-37b1b58a9fe7?w=500'],['Instant Coffee Sachet','Coffee',7,60,'https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=500'],['Bottled Water','Beverages',15,40,'https://images.unsplash.com/photo-1602143407151-7111542de6e8?w=500'],['Soft Drink','Beverages',20,36,'https://images.unsplash.com/photo-1554866585-cd94860890b7?w=500'],['Laundry Detergent','Household',12,25,'https://images.unsplash.com/photo-1585421514284-efb74c2b69ba?w=500'],['Bath Soap','Household',18,30,'https://images.unsplash.com/photo-1600857544200-b2f666a9a2ec?w=500'],['Toothpaste','Personal Care',45,15,'https://images.unsplash.com/photo-1609840114035-3c981b782dfe?w=500'],['Dishwashing Liquid','Household',35,18,'https://images.unsplash.com/photo-1585832770485-e68a5dbfad52?w=500']
 ].map((p,i)=>({id:'p'+(i+1),name:p[0],category:p[1],price:p[2],qty:p[3],image:p[4],cost:Math.max(1,p[2]*.7)}));}
const ADMIN_EMAIL='admin@tindatrack.test', LEGACY_ADMIN_PASSWORD='Admin123!';
const ADMIN_PASSWORD=process.env.ADMIN_PASSWORD||(IS_PRODUCTION?'':'admin123!');
if(IS_PRODUCTION&&!ADMIN_PASSWORD)throw Error('Set ADMIN_PASSWORD before starting in production.');
let initial=db(), admin=initial.users.find(u=>u.email===ADMIN_EMAIL);
if(!admin){const h=hash(ADMIN_PASSWORD);admin={id:'admin',name:'TindaTrack Admin',storeName:'TindaTrack',email:ADMIN_EMAIL,...h,role:'admin',token:null};initial.users.push(admin);initial.stores[admin.id]={products:defaultProducts(),sales:[],expenses:[],orders:[]};save(initial);}
else if(admin.role==='admin'&&process.env.ADMIN_PASSWORD&&hash(process.env.ADMIN_PASSWORD,admin.salt).hash!==admin.hash){Object.assign(admin,hash(process.env.ADMIN_PASSWORD));admin.token=null;save(initial);}
else if(admin.role==='admin'&&!IS_PRODUCTION&&hash(LEGACY_ADMIN_PASSWORD,admin.salt).hash===admin.hash){Object.assign(admin,hash(ADMIN_PASSWORD));admin.token=null;save(initial);}
const publicFiles=new Map([
 ['/index.html','index.html'],['/login.html','login.html'],['/register.html','register.html'],['/dashboard.html','dashboard.html'],
 ['/css/style.css','css/style.css'],['/js/script.js','js/script.js']
]);
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'};
http.createServer(async(req,res)=>{
 if(req.method==='OPTIONS'){res.writeHead(204,{'Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS'});return res.end();}
 const url=new URL(req.url,'http://localhost'); const p=url.pathname;
 try{
  if(p==='/healthz'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store'});return res.end('ok');}
  if(p.startsWith('/api/')){
   if(p==='/api/register'&&req.method==='POST'){const b=await body(req);if(!b.name||!b.storeName||!/^\S+@\S+\.\S+$/.test(b.email)||String(b.password||'').length<6)return send(res,400,{error:'Enter all fields and a password of at least 6 characters.'});const d=db(),email=b.email.toLowerCase();if(d.users.some(u=>u.email===email))return send(res,409,{error:'Email already registered.'});const h=hash(b.password),u={id:crypto.randomUUID(),name:b.name,storeName:b.storeName,email,...h,role:'owner',token:token()};d.users.push(u);d.stores[u.id]={products:defaultProducts(),sales:[],expenses:[],orders:[]};save(d);return send(res,201,{token:u.token,user:{name:u.name,storeName:u.storeName,email:u.email,role:u.role}});}
   if(p==='/api/login'&&req.method==='POST'){const b=await body(req),d=db(),u=d.users.find(x=>x.email===String(b.email||'').toLowerCase());if(!u||hash(b.password||'',u.salt).hash!==u.hash)return send(res,401,{error:'Incorrect email or password.'});u.token=token();save(d);return send(res,200,{token:u.token,user:{name:u.name,storeName:u.storeName,email:u.email,role:u.role}});}
   const a=auth(req);if(!a)return send(res,401,{error:'Please log in again.'});const {user}=a,d=a.data;
   if(p==='/api/logout'&&req.method==='POST'){user.token=null;save(d);return send(res,200,{ok:true});}
   if(p==='/api/data'&&req.method==='GET'){const store=d.stores[user.id]||{products:[],sales:[],expenses:[],orders:[]};return send(res,200,{user:{name:user.name,storeName:user.storeName,email:user.email,role:user.role},...store,admin:user.role==='admin'?{users:d.users.map(x=>({id:x.id,name:x.name,email:x.email,role:x.role})),stores:Object.keys(d.stores).length,orders:d.orders}:undefined});}
   const store=d.stores[user.id]||(d.stores[user.id]={products:[],sales:[],expenses:[],orders:[]});
   if(p==='/api/products'&&req.method==='POST'){if(user.role!=='admin')return send(res,403,{error:'Administrator access required.'});const b=await body(req);if(!b.name||Number(b.price)<0||Number(b.qty)<0)return send(res,400,{error:'Valid product name, price and quantity are required.'});const x={id:crypto.randomUUID(),name:b.name,category:b.category||'Others',price:Number(b.price),cost:Number(b.cost)||0,qty:Number(b.qty),image:b.image||'',lowStock:Number(b.lowStock)||5};store.products.push(x);save(d);return send(res,201,x);}
   if(p.startsWith('/api/products/')&&req.method==='DELETE'){if(user.role!=='admin')return send(res,403,{error:'Administrator access required.'});store.products=store.products.filter(x=>x.id!==p.split('/').pop());save(d);return send(res,200,{ok:true});}
   if(p.startsWith('/api/restock/')&&req.method==='POST'){const b=await body(req),x=store.products.find(x=>x.id===p.split('/').pop());if(!x||Number(b.qty)<1)return send(res,400,{error:'Choose a product and enter a restock quantity.'});x.qty+=Number(b.qty);if(b.cost!==undefined)x.cost=Number(b.cost);store.expenses.push({id:crypto.randomUUID(),title:`Restock: ${x.name}`,amount:Number(b.qty)*x.cost,date:new Date().toLocaleString('en-PH')});save(d);return send(res,200,x);}
   if(p==='/api/sale'&&req.method==='POST'){const b=await body(req),x=store.products.find(x=>x.id===b.productId),qty=Number(b.qty);if(!x||qty<1||qty>x.qty)return send(res,400,{error:'Invalid quantity or insufficient stock.'});x.qty-=qty;store.sales.push({id:crypto.randomUUID(),name:x.name,qty,total:qty*x.price,date:new Date().toLocaleString('en-PH')});save(d);return send(res,200,{ok:true});}
   if(p==='/api/orders'&&req.method==='POST'){const b=await body(req),items=Array.isArray(b.items)?b.items:[];if(!items.length)return send(res,400,{error:'Cart is empty.'});let total=0,lines=[];for(const it of items){const x=store.products.find(x=>x.id===it.id),q=Number(it.qty);if(!x||q<1||q>x.qty)return send(res,400,{error:`Insufficient stock for ${x?.name||'a product'}.`});lines.push({productId:x.id,name:x.name,qty:q,price:x.price});total+=q*x.price;}for(const it of lines){store.products.find(x=>x.id===it.productId).qty-=it.qty;}const order={id:crypto.randomUUID(),items:lines,total,date:new Date().toLocaleString('en-PH'),status:'Completed',owner:user.storeName};store.orders.push(order);d.orders.push(order);store.sales.push({id:order.id,name:`Order (${lines.length} products)`,qty:lines.reduce((s,x)=>s+x.qty,0),total,date:order.date});save(d);return send(res,201,order);}
   if(p==='/api/expense'&&req.method==='POST'){const b=await body(req);if(!b.title||Number(b.amount)<=0)return send(res,400,{error:'Enter an expense and valid amount.'});store.expenses.push({id:crypto.randomUUID(),title:b.title,amount:Number(b.amount),date:new Date().toLocaleString('en-PH')});save(d);return send(res,201,{ok:true});}
   return send(res,404,{error:'API endpoint not found.'});
  }
  const file=publicFiles.get(p==='/'?'/index.html':p);if(!file||!['GET','HEAD'].includes(req.method)){res.writeHead(404,{'X-Content-Type-Options':'nosniff'});return res.end('Not found');}const fullPath=path.join(ROOT,file);if(!fs.existsSync(fullPath)){res.writeHead(404);return res.end('Not found');}res.writeHead(200,{'Content-Type':mime[path.extname(fullPath)],'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'strict-origin-when-cross-origin'});if(req.method==='HEAD')return res.end();fs.createReadStream(fullPath).pipe(res);
 }catch(e){console.error(e);send(res,500,{error:'Server error'});}
}).listen(PORT,IS_PRODUCTION?'0.0.0.0':'127.0.0.1',()=>console.log(`TindaTrack running at http://localhost:${PORT}`));

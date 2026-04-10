import { useState, useEffect } from 'react';
import { initializeApp } from "firebase/app";
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { 
  getAuth, 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signOut,
  signInWithCredential // Naya import native login ke liye
} from "firebase/auth";
import { 
  getFirestore, 
  doc, 
  onSnapshot, 
  setDoc 
} from "firebase/firestore";


// ==========================================
// 🔥 FIREBASE CONFIG
// ==========================================
const firebaseConfig = {
  apiKey: "AIzaSyDwd4vUR2Ur7SXWwWxAhiu-W1zDOhgb0tw",
  authDomain: "mystockapp-376d3.firebaseapp.com",
  projectId: "mystockapp-376d3",
  storageBucket: "mystockapp-376d3.firebasestorage.app",
  messagingSenderId: "632037005840",
  appId: "1:632037005840:web:ea5e324d9c7162385a4895",
  measurementId: "G-BBD6N8K2WW"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const provider = new GoogleAuthProvider();

export default function App() {
  // --- APP STATES ---
  const [products, setProducts] = useState([]);
  const [history, setHistory] = useState([]);
  const [user, setUser] = useState(null); 
  const [loading, setLoading] = useState(true);
  
  // Splash Logic States
  const [isSplash, setIsSplash] = useState(true);
  const [fadeExit, setFadeExit] = useState(false);

  const [activeTab, setActiveTab] = useState('inventory');
  const [selectedCat, setSelectedCat] = useState('All');
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [deleteId, setDeleteId] = useState(null);
  const [showClearHistoryConfirm, setShowClearHistoryConfirm] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [showLowStockOnly, setShowLowStockOnly] = useState(false);
  const [formData, setFormData] = useState({ name: '', category: '', image: null, variants: [] });

  const LOW_STOCK_LIMIT = 20;

  // ==========================================
  // 🔄 LIFECYCLE & SYNC
  // ==========================================
  useEffect(() => {
    // 1. Splash Logic: Show video on white, then fade out
    const fadeTimer = setTimeout(() => setFadeExit(true), 2500); // Start fade out at 2.5s
    const splashTimer = setTimeout(() => setIsSplash(false), 3200); // Remove splash at 3.2s

    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        const userDoc = doc(db, "users", currentUser.uid);
        const unsubscribeData = onSnapshot(userDoc, (docSnap) => {
          if (docSnap.exists()) {
            setProducts(docSnap.data().products || []);
            setHistory(docSnap.data().history || []);
          }
          setLoading(false);
        });
        return () => unsubscribeData();
      } else {
        setProducts([]);
        setHistory([]);
        setLoading(false);
      }
    });

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(splashTimer);
      unsubscribeAuth();
    };
  }, []);

  const syncToCloud = async (newProducts, newHistory) => {
    if (user) {
      try {
        await setDoc(doc(db, "users", user.uid), {
          products: newProducts,
          history: newHistory
        }, { merge: true });
      } catch (e) { console.error("Cloud Sync Error:", e); }
    }
  };

  // ==========================================
  // 🛠️ ACTIONS
  // ==========================================
  const handleGoogleLogin = async () => {
    try {
      // Chrome browser bypass karne ke liye Native Auth call
      const result = await FirebaseAuthentication.signInWithGoogle();
      
      // Native result se credential nikal kar Firebase Auth ko dena
      const credential = GoogleAuthProvider.credential(result.credential.idToken);
      await signInWithCredential(auth, credential);

    } catch (error) {
      if (error.message !== "sign_in_cancelled") {
        alert("Login Failed: " + error.message);
      }
    }
  };

  const handleLogout = async () => { 
    await FirebaseAuthentication.signOut(); // Native signout
    await signOut(auth); 
  };

  const deleteSingleHistory = (id) => {
    const finalHistory = history.filter(item => item.id !== id);
    setHistory(finalHistory);
    syncToCloud(products, finalHistory);
  };

  const executeClearHistory = () => {
    setHistory([]);
    syncToCloud(products, []);
    setShowClearHistoryConfirm(false);
  };

  const saveStockChanges = (updatedProduct) => {
    const original = products.find(p => p.id === updatedProduct.id);
    const newLogs = [];
    updatedProduct.variants.forEach((v) => {
      const oldV = original.variants.find(ov => ov.id === v.id) || { qty: 0 };
      const currentQty = v.qty === '' ? 0 : Number(v.qty);
      const previousQty = oldV.qty === '' ? 0 : Number(oldV.qty);
      if (currentQty !== previousQty) {
        const diff = currentQty - previousQty;
        newLogs.push({
          id: Date.now() + Math.random(),
          msg: `${updatedProduct.name} (${v.name}): ${diff > 0 ? 'Stock In' : 'Stock Out'} ${Math.abs(diff)} units`,
          date: new Date().toLocaleString()
        });
      }
    });
    const finalProducts = products.map(p => p.id === updatedProduct.id ? updatedProduct : p);
    const finalHistory = [...newLogs, ...history];
    setProducts(finalProducts);
    setHistory(finalHistory);
    syncToCloud(finalProducts, finalHistory);
    setEditingProduct(null);
  };

  const handleImage = (e, target) => {
    const file = e.target.files[0];
    const reader = new FileReader();
    reader.onload = () => {
      if (target === 'form') setFormData({ ...formData, image: reader.result });
      else setEditingProduct({ ...editingProduct, image: reader.result });
    };
    if (file) reader.readAsDataURL(file);
  };

  // ==========================================
  // 🔍 COMPUTED DATA
  // ==========================================
  const allCategories = [...new Set(products.map(p => p.category || 'General'))];
  const categoriesList = ['All', ...allCategories];
  
  const filteredProducts = products.filter(p => {
    const matchesCat = selectedCat === 'All' || (p.category || 'General') === selectedCat;
    const matchesSearch = p.name.toLowerCase().includes(searchTerm.toLowerCase()) || (p.category || 'General').toLowerCase().includes(searchTerm.toLowerCase());
    const hasLowStockVariant = p.variants.some(v => (v.qty === '' ? 0 : Number(v.qty)) < LOW_STOCK_LIMIT);
    return showLowStockOnly ? (matchesCat && matchesSearch && hasLowStockVariant) : (matchesCat && matchesSearch);
  });

  const totalUnits = products.reduce((acc, p) => acc + p.variants.reduce((vAcc, v) => vAcc + Number(v.qty || 0), 0), 0);
  const totalStockValue = products.reduce((acc, p) => acc + p.variants.reduce((vAcc, v) => vAcc + (Number(v.qty || 0) * Number(v.price || 0)), 0), 0);

// ==========================================
  // 🎥 RENDER: SPLASH SCREEN (WHITE BACKGROUND)
  // ==========================================
  if (isSplash) {
    return (
      <div className={`fixed inset-0 bg-white flex items-center justify-center z-[999] transition-opacity duration-1000 ${fadeExit ? 'opacity-0' : 'opacity-100'}`}>
        <div className="w-[320px] aspect-square animate-in fade-in zoom-in duration-1000">
          <video 
            autoPlay 
            muted 
            loop 
            playsInline 
            controls={false}
            disablePictureInPicture
            onContextMenu={(e) => e.preventDefault()}
            preload="auto"
            poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
            className="w-full h-full object-contain pointer-events-none" 
          >
            <source src="/videos/logo.mp4" type="video/mp4" />
          </video>
        </div>
      </div>
    );
  }

  if (loading) return <div className="min-h-screen bg-white flex items-center justify-center text-slate-900 font-black tracking-widest animate-pulse">SYNCING...</div>;

  // ==========================================
  // 🔐 RENDER: LOGIN SCREEN
  // ==========================================
  if (!user) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6 animate-in fade-in duration-1000">
        <div className="bg-white p-12 rounded-[3.5rem] w-full max-w-sm shadow-2xl text-center">
          <div className="flex justify-center mb-8">
            <div className="w-[180px] aspect-[16/7] rounded-3xl overflow-hidden bg-slate-50 relative">
                {/* Overlay layer to block touches */}
                <div className="absolute inset-0 z-10 bg-transparent" />
                <video 
                  autoPlay 
                  muted 
                  loop 
                  playsInline 
                  controls={false}
                  disablePictureInPicture
                  onContextMenu={(e) => e.preventDefault()}
                  preload="auto"
                  poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
                  className="w-full h-full object-cover pointer-events-none" 
                >
                  <source src="/videos/logo.mp4" type="video/mp4" />
                </video>
            </div>
          </div>
          <h2 className="text-3xl font-black text-slate-900">Welcome</h2>
          <p className="text-slate-400 font-bold text-[10px] uppercase mt-2 tracking-widest mb-10">Inventory Cloud Portal</p>
          <button onClick={handleGoogleLogin} className="w-full flex items-center justify-center gap-4 bg-white border-2 border-slate-100 p-5 rounded-[2rem] font-bold text-slate-600 hover:bg-slate-50 active:scale-95 transition-all shadow-lg">
            <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" className="w-6 h-6" alt="google" />
            Login with Google
          </button>
        </div>
      </div>
    );
  }

  // ==========================================
  // 📱 RENDER: MAIN APPLICATION
  // ==========================================
  return (
    <div className="min-h-screen bg-[#f8fafc] pb-44 font-sans text-slate-900 animate-in fade-in duration-1000">
      <header className="p-4 bg-white sticky top-0 z-40 border-b border-slate-50">
        <div className="max-w-2xl mx-auto flex justify-between items-center">
          <div className="w-[150px] aspect-[16/7] rounded-2xl overflow-hidden relative">
              <div className="absolute inset-0 z-10 bg-transparent" />
              <video 
                autoPlay 
                muted 
                loop 
                playsInline 
                controls={false}
                disablePictureInPicture
                onContextMenu={(e) => e.preventDefault()}
                preload="auto"
                poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
                className="w-full h-full object-cover pointer-events-none" 
              >
                <source src="/videos/logo.mp4" type="video/mp4" />
              </video>
          </div>
          <div className="flex items-center gap-3">
              <button onClick={handleLogout} className="p-4 bg-slate-100 rounded-2xl hover:text-red-500 transition-colors">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M17 16l4-4m0 0l-4-4m4 4H7" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </button>
              <button onClick={() => setShowAddForm(true)} className="bg-[#0f172a] text-white px-7 py-4 rounded-3xl font-bold text-sm shadow-xl active:scale-95 transition-all">+ Add</button>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto p-4 pt-8">
        {activeTab === 'inventory' && (
          <div className="animate-in fade-in duration-500">
            <div className="mb-6 flex gap-3">
              <input type="text" placeholder="Search..." className="flex-1 bg-white border border-slate-100 p-5 rounded-3xl shadow-sm outline-none font-bold text-sm" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
              <button onClick={() => setShowLowStockOnly(!showLowStockOnly)} className={`px-6 rounded-3xl font-black text-[10px] border transition-all ${showLowStockOnly ? 'bg-red-500 text-white border-red-500' : 'bg-white text-slate-400 border-slate-100'}`}>LOW</button>
            </div>

            <div className="bg-[#0f172a] p-8 rounded-[2.5rem] text-white shadow-2xl mb-6">
              <p className="text-[10px] font-bold uppercase opacity-50 tracking-widest mb-1">Total Stock Value</p>
              <h2 className="text-3xl font-black">₹{totalStockValue.toLocaleString()}</h2>
            </div>

            <div className="grid grid-cols-2 gap-4 mb-8">
              <div className="bg-white p-6 rounded-[2.5rem] border border-slate-50 shadow-sm text-center">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Total Units</p>
                <h2 className="text-xl font-black">{totalUnits}</h2>
              </div>
              <div className="bg-white p-6 rounded-[2.5rem] border border-slate-50 shadow-sm text-center">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Items</p>
                <h2 className="text-xl font-black">{products.length}</h2>
              </div>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-6 no-scrollbar">
              {categoriesList.map(cat => (
                <button key={cat} onClick={() => setSelectedCat(cat)} className={`px-6 py-2.5 rounded-2xl text-[10px] font-black uppercase tracking-widest whitespace-nowrap transition-all ${selectedCat === cat ? 'bg-indigo-600 text-white shadow-lg' : 'bg-white text-slate-400 border border-slate-100'}`}>{cat}</button>
              ))}
            </div>

            <div className="grid gap-4">
              {filteredProducts.map((p) => {
                const totalQty = p.variants.reduce((a,b)=>a + Number(b.qty || 0), 0);
                const isLow = p.variants.some(v => (v.qty === '' ? 0 : Number(v.qty)) < LOW_STOCK_LIMIT);
                return (
                  <div key={p.id} onClick={() => setEditingProduct(JSON.parse(JSON.stringify(p)))} className={`bg-white p-5 rounded-[2.5rem] border-2 transition-all flex items-center gap-6 cursor-pointer group shadow-sm hover:shadow-xl ${isLow ? 'border-red-100 bg-red-50/20' : 'border-slate-50'}`}>
                    <img src={p.image || 'https://via.placeholder.com/100'} className="w-20 h-20 rounded-3xl object-cover shadow-sm" alt="product" />
                    <div className="flex-1">
                      <h3 className="font-bold text-xl text-slate-800 group-hover:text-indigo-600 transition-colors">{p.name}</h3>
                      <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-1">{p.category || 'General'}</p>
                    </div>
                    <div className="text-right pr-4">
                       <p className={`text-3xl font-black tracking-tighter ${isLow ? 'text-red-500' : 'text-slate-800'}`}>{totalQty}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'history' && (
          <div className="space-y-4 animate-in slide-in-from-bottom-5 duration-500">
            <div className="flex justify-between items-center mb-8">
               <h2 className="text-xl font-black text-slate-900">Activity Logs</h2>
               <div className="flex gap-2">
                 <button onClick={() => window.print()} className="text-[10px] font-black text-indigo-600 bg-indigo-50 px-5 py-3 rounded-2xl">PDF</button>
                 {history.length > 0 && <button onClick={() => setShowClearHistoryConfirm(true)} className="text-[10px] font-black text-red-500 bg-red-50 px-5 py-3 rounded-2xl">Clear All</button>}
               </div>
            </div>
            {history.map(item => (
              <div key={item.id} className="bg-white p-5 rounded-[2rem] border border-slate-100 flex items-center justify-between group">
                <div className="flex items-center gap-4">
                  <div className={`w-10 h-10 rounded-2xl flex items-center justify-center font-bold ${item.msg.includes('Stock In') ? 'bg-emerald-50 text-emerald-500' : 'bg-rose-50 text-rose-500'}`}>
                    {item.msg.includes('Stock In') ? '↓' : '↑'}
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-700">{item.msg}</p>
                    <p className="text-[10px] text-slate-400 font-bold uppercase">{item.date}</p>
                  </div>
                </div>
                <button onClick={() => deleteSingleHistory(item.id)} className="w-8 h-8 rounded-full text-slate-200 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all">×</button>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Floating Navbar */}
      <div className="fixed bottom-10 left-1/2 -translate-x-1/2 z-50 w-full max-w-[260px]">
          <nav className="bg-slate-900/95 backdrop-blur-2xl border border-white/10 rounded-[2.8rem] p-2 flex justify-between shadow-2xl">
            <button onClick={() => setActiveTab('inventory')} className={`relative flex-1 py-4 flex flex-col items-center transition-all ${activeTab === 'inventory' ? 'text-white' : 'text-slate-500'}`}>
                {activeTab === 'inventory' && <div className="absolute inset-0 bg-indigo-600 rounded-full -z-10 animate-in zoom-in" />}
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.5"><path d="M4 6h16M4 12h16m-7 6h7" strokeLinecap="round"/></svg>
            </button>
            <button onClick={() => setActiveTab('history')} className={`relative flex-1 py-4 flex flex-col items-center transition-all ${activeTab === 'history' ? 'text-white' : 'text-slate-500'}`}>
                {activeTab === 'history' && <div className="absolute inset-0 bg-indigo-600 rounded-full -z-10 animate-in zoom-in" />}
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.5"><path d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" strokeLinecap="round"/></svg>
            </button>
          </nav>
      </div>

      {/* MODALS remain same for CRUD operations... */}
      {showClearHistoryConfirm && (
        <div className="fixed inset-0 bg-slate-900/95 z-[100] flex items-center justify-center p-6">
          <div className="bg-white p-10 rounded-[3.5rem] w-full max-w-xs text-center animate-in zoom-in">
            <h3 className="text-2xl font-black mb-2">Clear Logs?</h3>
            <p className="text-slate-400 text-xs font-bold">This will permanently delete everything from the cloud history.</p>
            <div className="flex flex-col gap-3 mt-8">
              <button onClick={executeClearHistory} className="w-full p-5 bg-red-500 text-white font-black rounded-[2rem] active:scale-95 transition-all">Yes, Wipe Data</button>
              <button onClick={() => setShowClearHistoryConfirm(false)} className="w-full p-5 font-bold text-slate-400">Cancel</button>
            </div>
          </div>
        </div>
      )}

      {showAddForm && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-xl z-[70] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-[3.5rem] p-10 shadow-2xl animate-in zoom-in-95 max-h-[90vh] overflow-y-auto no-scrollbar">
             <h2 className="text-3xl font-black mb-8">New Item</h2>
             <div className="space-y-6">
                <div className="w-full h-32 bg-slate-50 border-2 border-dashed border-slate-200 rounded-[2rem] relative flex items-center justify-center overflow-hidden">
                   {formData.image ? <img src={formData.image} className="w-full h-full object-cover" alt="preview" /> : <span className="text-[10px] font-black text-slate-400 uppercase">📸 Upload Photo</span>}
                   <input type="file" onChange={(e)=>handleImage(e, 'form')} className="absolute inset-0 opacity-0 cursor-pointer" />
                </div>
                <input placeholder="Item Name" className="w-full p-5 bg-slate-50 rounded-2xl outline-none font-bold text-lg" onChange={e => setFormData({...formData, name: e.target.value})} />
                <input placeholder="Category" className="w-full p-4 bg-slate-50 rounded-2xl outline-none font-bold text-[10px] uppercase tracking-widest" onChange={e => setFormData({...formData, category: e.target.value})} />
                
                <div className="space-y-3">
                  {formData.variants.map((v, i) => (
                    <div key={i} className="flex gap-2 items-center">
                      <input placeholder="Size/Type" className="flex-1 p-4 bg-slate-50 rounded-xl outline-none font-bold text-xs" value={v.name} onChange={e => { const vArr = [...formData.variants]; vArr[i].name = e.target.value; setFormData({...formData, variants: vArr}); }} />
                      <input type="number" placeholder="₹" className="w-20 p-4 bg-indigo-50/50 rounded-xl outline-none font-bold text-xs text-center text-indigo-600" value={v.price} onChange={e => { const vArr = [...formData.variants]; vArr[i].price = e.target.value; setFormData({...formData, variants: vArr}); }} />
                      <input type="number" placeholder="Qty" className="w-16 p-4 bg-slate-50 rounded-xl outline-none font-bold text-xs text-center" value={v.qty} onChange={e => { const vArr = [...formData.variants]; vArr[i].qty = e.target.value; setFormData({...formData, variants: vArr}); }} />
                    </div>
                  ))}
                  <button onClick={() => setFormData({...formData, variants: [...formData.variants, {id: Date.now() + Math.random(), name: '', price: '', qty: ''}]})} className="w-full py-4 border-2 border-dashed border-slate-100 rounded-2xl text-[10px] font-black text-indigo-500 uppercase">+ Add Variant</button>
                </div>

                <div className="pt-4 flex flex-col gap-2">
                  <button onClick={() => { 
                    if(!formData.name) return; 
                    const finalVs = formData.variants.length === 0 ? [{id: Date.now(), name: 'Default', price: '', qty: ''}] : formData.variants;
                    const newProducts = [{...formData, variants: finalVs, id: Date.now()}, ...products]; 
                    setProducts(newProducts); 
                    syncToCloud(newProducts, history); 
                    setShowAddForm(false); 
                    setFormData({name:'', category:'', image:null, variants:[]}); 
                  }} className="w-full bg-slate-900 text-white p-6 rounded-[2.5rem] font-bold shadow-xl active:scale-95 transition-all">Confirm Entry</button>
                  <button onClick={() => setShowAddForm(false)} className="w-full p-4 font-bold text-slate-400 text-sm">Cancel</button>
                </div>
             </div>
          </div>
        </div>
      )}

      {editingProduct && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-[60] flex items-end md:items-center justify-center animate-in fade-in">
          <div className="bg-white w-full max-w-xl rounded-t-[4rem] md:rounded-[3.5rem] p-10 shadow-2xl max-h-[90vh] overflow-y-auto no-scrollbar">
            <div className="flex justify-between items-center mb-10">
              <h2 className="text-3xl font-black">Update Stock</h2>
              <button onClick={() => setDeleteId(editingProduct.id)} className="p-4 bg-red-50 text-red-500 rounded-2xl active:scale-95 transition-all"><svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.5"><path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" strokeLinecap="round" strokeLinejoin="round"/></svg></button>
            </div>
            <div className="space-y-8">
               <div className="flex gap-6 items-center bg-slate-50 p-6 rounded-[2.5rem]">
                  <div className="relative w-24 h-24 rounded-3xl overflow-hidden shadow-xl border-4 border-white">
                    <img src={editingProduct.image || 'https://via.placeholder.com/100'} className="w-full h-full object-cover" alt="edit" />
                    <input type="file" onChange={(e) => handleImage(e, 'edit')} className="absolute inset-0 opacity-0 cursor-pointer" />
                  </div>
                  <div className="flex-1">
                    <input className="w-full bg-transparent font-black text-2xl outline-none" value={editingProduct.name} onChange={e => setEditingProduct({...editingProduct, name: e.target.value})} />
                    <p className="text-indigo-500 font-bold text-xs uppercase tracking-widest">{editingProduct.category || 'General'}</p>
                  </div>
               </div>
               <div className="space-y-4">
                  {editingProduct.variants.map((v, i) => (
                    <div key={v.id} className="flex gap-3 items-center">
                      <div className="flex-1 bg-slate-50 p-4 rounded-[1.8rem] flex items-center justify-between gap-4">
                        <div className="flex flex-col flex-1">
                           <input className="bg-transparent font-bold text-slate-700 outline-none text-sm" value={v.name} onChange={e => { const vs = [...editingProduct.variants]; vs[i].name = e.target.value; setEditingProduct({...editingProduct, variants: vs}); }} />
                           <input type="number" className="bg-transparent font-black text-indigo-500 outline-none text-[11px] w-16" value={v.price} onChange={e => { const vs = [...editingProduct.variants]; vs[i].price = e.target.value; setEditingProduct({...editingProduct, variants: vs}); }} />
                        </div>
                        <div className="flex items-center gap-2 bg-white rounded-2xl p-1 shadow-sm">
                          <button onClick={() => { const vs = [...editingProduct.variants]; vs[i].qty = Math.max(0, Number(vs[i].qty || 0) - 1); setEditingProduct({...editingProduct, variants: vs}) }} className="w-8 h-8 font-black text-slate-200 hover:text-red-500 transition-colors">-</button>
                          <input type="number" className={`w-10 text-center font-black text-sm bg-transparent outline-none ${Number(v.qty || 0) < LOW_STOCK_LIMIT ? 'text-red-600' : 'text-emerald-600'}`} value={v.qty} onChange={(e) => { const vs = [...editingProduct.variants]; vs[i].qty = e.target.value; setEditingProduct({...editingProduct, variants: vs}); }} />
                          <button onClick={() => { const vs = [...editingProduct.variants]; vs[i].qty = Number(vs[i].qty || 0) + 1; setEditingProduct({...editingProduct, variants: vs}) }} className="w-8 h-8 font-black text-slate-200 hover:text-indigo-500 transition-colors">+</button>
                        </div>
                      </div>
                      <button onClick={() => { const vs = editingProduct.variants.filter((_, idx) => idx !== i); setEditingProduct({...editingProduct, variants: vs}); }} className="w-10 h-10 bg-red-50 text-red-300 rounded-xl">×</button>
                    </div>
                  ))}
               </div>
               <div className="flex gap-4 pt-6">
                <button onClick={() => setEditingProduct(null)} className="flex-1 p-5 font-bold text-slate-400">Cancel</button>
                <button onClick={() => saveStockChanges(editingProduct)} className="flex-1 bg-slate-900 text-white p-5 rounded-[2.8rem] font-bold shadow-2xl active:scale-95 transition-all">Update</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {deleteId && (
        <div className="fixed inset-0 bg-slate-900/95 z-[100] flex items-center justify-center p-6">
          <div className="bg-white p-10 rounded-[3.5rem] w-full max-w-xs text-center animate-in zoom-in">
            <h3 className="text-2xl font-black mb-2">Delete Item?</h3>
            <p className="text-slate-400 text-xs font-bold">This will remove the product and all its variants.</p>
            <div className="flex flex-col gap-3 mt-8">
              <button onClick={() => { const newProducts = products.filter(p => p.id !== deleteId); setProducts(newProducts); syncToCloud(newProducts, history); setEditingProduct(null); setDeleteId(null); }} className="w-full p-5 bg-red-500 text-white font-bold rounded-[2rem] active:scale-95 transition-all">Confirm Delete</button>
              <button onClick={() => setDeleteId(null)} className="w-full p-5 font-bold text-slate-400">Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
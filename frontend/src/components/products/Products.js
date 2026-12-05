import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import TouchKeyboard from '../common/TouchKeyboard';
import $ from "jquery";
import { useDispatch, useSelector } from "react-redux";
import { Form, Modal, ModalBody, ModalFooter, ModalHeader } from 'reactstrap'
import { commonApiSlice,useGetProductCategoriesQuery, useGetProductsQuery, useGetTaxesQuery } from "../../features/centerSlice";
import { dealHost, Warning, wrapText } from "../../helpers/utils";
import toast, { LoaderIcon } from "react-hot-toast";
import axios from "axios";
import { preview } from "../../helpers/attachments";
import labelImg from "../../asset/images/default.png";
import { useSearch } from '../../contexts/SearchContext'
import SearchBoard from "../pos/SearchBoard";
import 'select2';
import 'select2/dist/css/select2.min.css';
import { PagedFrame, SortHeader, matchesSearch, textType, usePagedRows } from '../common/PagedTable';

// Products list and grid: only the page on screen is built (components/common/PagedTable.js).
// Before, jQuery DataTables drew every product and moved the table behind React's back; with the
// "deleting" switch that skipped its clean-up after an edit or a delete, that could crash the
// screen ("removeChild ... not a child of this node", shop's till 2026-12-05).
const isNumberOrEmpty = v => v === null || v === undefined || String(v).trim() === '' || /^-?\d+(\.\d+)?$/.test(String(v).trim());
/** The description column as DataTables sorted it: the shown text (shortened, then the full text). */
const descriptionText = desc => { const d = desc ?? ''; return `${wrapText(d, 45)} ${d.length > 45 ? d : ''}`.trim(); };
const NO_TEXT = () => '';
const NO_COLUMNS = {};

const Products = () => {
    const selectRef = useRef();
    const keyboardRef = useRef();
    const dispatch = useDispatch()

    const {data:categories, isSuccess:catSuccess} = useGetProductCategoriesQuery();
    const {data:taxess, isSuccess:taxAaGaya} = useGetTaxesQuery();
    const { searchQuery, setSearchQuery ,focused, setFocused} = useSearch()
    const [ focusedField, setFocusedField ] = useState(null)
    const [ rowData, setRowData ] = useState([]);
    const {currency, hasKeyboard, appKey } = useSelector( state=> state.auth );
    const [modal, setModal ] = useState(false);
    const { data, isSuccess } = useGetProductsQuery();
    let [ editingProduct, setEditingProduct ] = useState({});
    const [ cats, setCats ] = useState([]);
    const [ taxes, setTaxes ] = useState([]);
    const [ uploadedSrc, setPlaceholder ] = useState('');
    const [ view, setView] = useState('list');
    const changeProductField = e => setEditingProduct({ ...editingProduct, [e.target.name]: e.target.value });

    

    

    const onChange =  e => setEditingProduct({...editingProduct, [focusedField]:e})

    const handleFile = e => {
        let file = e.target.files[0];
        var reader = new FileReader();
        reader.readAsDataURL(file);
        setEditingProduct({ ...editingProduct, uploaded:file })
        reader.onload = function() {
            setPlaceholder(reader.result)
        }
    }

    const handleImgError = e => {
        e.target.src = labelImg
    }

    const handleProductUpdate = async(e) => {
        e.preventDefault();
        let fd = new FormData();
        if(editingProduct.catName) {
            setEditingProduct({ ...editingProduct, category_id: cats.find(c => c.name === editingProduct['catName']).id })
        }
        for (const key in editingProduct) {
            if(key!=='catName') fd.append(key, editingProduct[key])
        }
        let cat = cats.find( c => c.id === parseInt(editingProduct?.category_id))?.name
        fd.append('catName', cat)
        fd.append('appKey', appKey)
        try {
            const {data} = await axios.post(`products/update`, fd, {
                headers: {
                    'Accept': 'application/json',
                    "Content-Type" : "multipart/form-data",
                    'pos-token' : localStorage.getItem('pos-token')
                }
            });
            if(data.status) {
                toast.success("Product updated!");
                if(data.updated.image && (data.updated.image).indexOf('products')!==-1) {
                    setPlaceholder(null)
                }
                // The list redraws from the products list (before, its cells were patched by hand).
                dispatch(
                    commonApiSlice.util.updateQueryData('getProducts', undefined, (draft) => {
                        const {products} = draft
                        const {updated} = data;
                        const index = products.findIndex((item) => item.id === parseInt(updated.id))
                        if (index !== -1) {
                            draft['products'][index] = updated;
                            draft['products'][index]['catName'] = cats.find( c => c.id === updated.category_id)?.name;    
                        }
                    })
                ); 
                dispatch(
                    commonApiSlice.util.updateQueryData('getPosProducts', undefined, (draft) => {
                        const {products} = draft
                        const {updated} = data;
                        const index = products.findIndex((item) => item.id === parseInt(updated.id))
                        if (index !== -1) {
                            draft['products'][index] = updated;
                        }
                    })
                )
                if(!data.wasTrue) {
                    if(data.code==='ENOTFOUND') {
                        Warning("Not connected to internet!");
                    } else {
                        Warning("Product not updated on phone! Try syncing first with correct key");
                    }
                    dispatch({ type:"SET_APP_KEY", payload:"" })
                }
                setModal(false)
            } else {
                toast.error(data.message); 
            }
        } catch (error) {
            toast.error(`Exception`);
            console.log(error)
        }
        
    }
  
    const toggleModal = () => {
        setModal(!modal);
        setPlaceholder('')
        setFocusedField('')
    }
    const [preset, setPreset] = useState('');

    const edit = (product) => {
        setEditingProduct(product);
        setModal(true)
    }

    async function removeProduct(id) {
        if(window.confirm("Are you sure")) {
            try {
                const {data} = await axios.get(`/products/remove/${id+'_'+appKey}`); 
                if(data.status) {
                    // The row goes away with the products list (before: removed from the table by hand).
                    dispatch(
                        commonApiSlice.util.updateQueryData('getProducts', undefined, (draft) => {
                            if (draft?.products) draft['products'] = draft.products.filter( product => product?.id !== parseInt(id) )
                        })
                    )
                    if(data.disconnected) {
                        Warning("Product not deleted on phone due to internet!")
                    }
                    if(!data.data.status) {
                        toast("Product not removed from mobile, Since the application key is not registered! Sync the products to register!",
                            {
                                icon: '⚠️',
                                style: {
                                    borderRadius: '10px',
                                    background: '#333',
                                    color: '#fff',
                                },
                                duration: 9999
                            }
                        );
                    }
                    toast.success(data.message)
                } else {
                    toast.error(data.message)
                }

                setTimeout(()=> {
                    dispatch(
                        commonApiSlice.util.updateQueryData('getProducts', undefined, (draft) => {
                            let {products} = draft
                            if( products ) {
                                draft['products'] = products?.filter( product => product?.id !== parseInt(id) )
                            }
                        })
                    )
                    dispatch(
                        commonApiSlice.util.updateQueryData('getPosProducts', undefined, draft => {
                            let {products} = draft;
                            if(products) {
                                draft['products'] = products.filter( item => item.id!== parseInt(id))
                            }
                        })
                    )
                    dispatch({ type:"RESET_KART" })
                },800)
            } catch (error) {
                toast.error("Error removing product")
                console.log(error.message);
            }
        }
    }

    useEffect(() => {
        const handleDataReceived = (data) => console.log(data);
        window.electronAPI?.onDataReceived(handleDataReceived);
    }, []);

    const labelStyle = {
        cursor: 'pointer',
        borderRadius: '10px',
        height: '145px',
        width: '145px'
    }

    useEffect(()=> {
        if(catSuccess){
            setCats(categories.categories)
        }
    },[catSuccess, categories])

    useEffect(()=> {
        if(taxAaGaya) setTaxes(taxess.taxes);
    },[taxess, taxAaGaya])

    // Search: the box, the top bar's search and the on-screen search keyboard share searchQuery;
    // cleared when leaving the page, as before.
    const [ filter, setFilter ] = useState('');
    useEffect(()=>{
        setFilter(typeof searchQuery === 'string' ? searchQuery : '')
    },[searchQuery])
    useEffect(() => () => setSearchQuery(''), [setSearchQuery])
    const onSearch = value => { setFilter(value); setSearchQuery(value) }

    useEffect(()=> {
        keyboardRef.current?.setInput(preset)
    },[preset])

    // "Filter by Category" keeps its select2 look; select2 reports a choice as a jQuery change.
    const [ catFilter, setCatFilter ] = useState('');
    useEffect(() => {
        const select = $('select[name=cats]');
        select.select2();
        select.on('change', () => setCatFilter(select.val() || ''));
        return () => {
            select.off('change');
            try { select.select2('destroy'); } catch (e) { /* already gone */ }
        };
    }, []);
    const shown = useMemo(() => (catFilter ? rowData.filter(row => (row.catName ?? '') === catFilter) : rowData), [rowData, catFilter]);

    // The list: searched over the shown columns (as DataTables), in the products' own order until a
    // title is tapped; sorted as DataTables did (its type detection on the values).
    const rowText = useCallback(row => [row.name, row.catName ?? '', `${currency} ${row.price}`, row.code ?? '', descriptionText(row.sales_desc), 'Edit', row.code ? 'Barcode' : '', 'Delete'].join('  '), [currency]);
    const columns = useMemo(() => {
        const names = rowData.map(r => r.name);
        const categories = rowData.map(r => r.catName);
        const codes = rowData.map(r => r.code);
        return {
            name: { value: r => r.name, type: textType(names) },
            category: { value: r => r.catName, type: textType(categories) },
            price: { value: r => r.price, type: 'number' },
            code: { value: r => r.code, type: codes.every(isNumberOrEmpty) ? 'number' : textType(codes) },
            description: { value: r => descriptionText(r.sales_desc).toLowerCase(), type: 'ascii' },
        };
    }, [rowData]);
    const listPaging = usePagedRows(shown, { search: filter, toText: rowText, columns, initialSort: null, totalCount: rowData.length });

    // The grid: three different products to a row (before, each row showed one product three
    // times), 10/25/50 rows a page, the same search and category.
    const gridRows = useMemo(() => {
        const list = shown.filter(p => matchesSearch(rowText(p), filter));
        const rows = [];
        for (let i = 0; i < list.length; i += 3) rows.push(list.slice(i, i + 3));
        return rows;
    }, [shown, filter, rowText]);
    const gridPaging = usePagedRows(gridRows, { search: '', toText: NO_TEXT, columns: NO_COLUMNS, initialSort: null, lengths: [10, 25, 50] });
    const setGridPage = gridPaging.setPage;
    useEffect(() => setGridPage(0), [filter, catFilter, setGridPage]);

    const handleView = view => setView(view)

    const openImage = image => {
        if (image) preview([image], image.indexOf('https:') === -1)
    }

    const printBarcode = dataset => {
        if(window.electronAPI) {
            window.electronAPI.generateBarcode(dataset)
        } else {
            Warning("Connect to a printer first!")
        }
    }
   
    useEffect(()=> {
        if(isSuccess) setRowData(data.products)
    },[isSuccess, data])
  
    return (
        <> 
        <div className="row w-100 h-100 mt-4"> 
            <div className="col-lg-12 grid-margin stretch-card"> 
                <div className="card">
                    <div className="card-header" >
                        <div className="flex-end d-flex w-100" style={{justifyContent:'space-between'}}>
                            <div className="d-flex" style={{width:'140px',justifyContent:'space-around',alignItems:'center'}}>
                                <button type="button" className={`btn btn-outline-light btn-sm`} style={{ backgroundColor:view==='grid' && '#55aaad', color: view=== 'grid' && '#fff' }} onClick={()=>handleView('grid')} > Grid </button>
                                <button type="button" className={`btn btn-outline-light btn-sm`} style={{ backgroundColor:view==='list' && '#55aaad',color: view=== 'list' &&'#fff' }} onClick={()=>handleView('list')} > List </button>
                            </div>
                            <div>
                                <select name="cats">
                                    <option value="">Filter by Category</option>
                                    <option value="">Reset</option>
                                    {cats.map( a => <option>{a.name}</option>)}
                                </select>
                            </div>
                        </div>
                    </div>
                    <div className="card-body table-responsive">
                        {view==='list' && (
                            <PagedFrame paging={listPaging} search={filter} onSearch={onSearch} onSearchClick={() => setFocused(true)} idPrefix="products">
                            <table className='table dataTable' style={{width:'100%'}} onClick={() => setFocused(false)}>
                                <thead>
                                    <tr>
                                        <SortHeader label="Name" columnKey="name" paging={listPaging} />
                                        <SortHeader label="Category" columnKey="category" paging={listPaging} />
                                        <SortHeader label="Price" columnKey="price" paging={listPaging} />
                                        <SortHeader label="Barcode" columnKey="code" paging={listPaging} />
                                        <SortHeader label="Description" columnKey="description" paging={listPaging} />
                                        <th>Image</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {listPaging.pageRows.map(row => (
                                        <tr key={row.id} id={row.id} className={`${row.id}_`}>
                                            <td>{row.name}</td>
                                            <td>{row.catName}</td>
                                            <td>{`${currency} ${row.price}`}</td>
                                            <td>{row.code}</td>
                                            <td>
                                                <p className="wrapped-text">
                                                    {wrapText(row.sales_desc ?? '', 45)}
                                                    {row.sales_desc?.length > 45 ? <span className="tooltiptext">{row.sales_desc}</span> : null}
                                                </p>
                                            </td>
                                            <td>
                                                <div className="position-relative img">
                                                    <img className='img-fluid img-thumbnail' src={dealHost(row.image ?? labelImg)} alt='' onError={handleImgError} onClick={() => openImage(row.image)} />
                                                </div>
                                            </td>
                                            <td>
                                                <button type="button" className="edit-list btn btn-success btn-sm btn-rounded" onClick={() => edit(row)}>Edit</button>
                                                {row.code ? <> <button type="button" className="barcode-list btn btn-success btn-sm btn-rounded" onClick={() => printBarcode({ code: String(row.code), name: String(row.name), price: String(row.price) })}>Barcode</button></> : null}
                                                {' '}<button type="button" className="delete-list btn btn-danger btn-sm btn-rounded" onClick={() => removeProduct(row.id)}>Delete</button>
                                            </td>
                                        </tr>
                                    ))}
                                    {!listPaging.pageRows.length && <tr><td colSpan={7} className='dt-empty'>{!isSuccess ? 'Loading…' : rowData.length ? 'No matching records found' : 'No data available in table'}</td></tr>}
                                </tbody>
                            </table>
                            </PagedFrame>
                        )}
                        {view === 'grid' && (
                            <PagedFrame paging={gridPaging} search={filter} onSearch={onSearch} onSearchClick={() => setFocused(true)} idPrefix="products-grid">
                            <table className='table grid-view dataTable' style={{width:'100%'}} onClick={() => setFocused(false)}>
                                <thead>
                                    <tr className='d-none'><th></th><th></th><th></th></tr>
                                </thead>
                                <tbody>
                                    {gridPaging.pageRows.map(cells => (
                                        <tr key={cells.map(c => c.id).join('-')}>
                                            {cells.map(row => (
                                                <td key={row.id}>
                                                    <div className="card-body d-flex grid-view w-100">
                                                        <div className="col-9 d-block">
                                                            <div className="row">
                                                                <strong className="wrapped-text">{wrapText(row.name, 50)}<span className={row.name?.length > 28 ? 'tooltiptext' : 'd-none'}>{row.name}</span></strong>
                                                            </div>
                                                            <div className="row mt-2">
                                                                <p> Price: {currency + ' ' + row.price}
                                                                    <button type="button" className="btn btn-sm ms-2 bcode" style={{border:'1px solid gray'}} onClick={() => printBarcode({ code: String(row.code), name: String(row.name), price: String(row.price) })}>
                                                                        <i className="fa-solid fa-barcode" style={{fontSize:'1rem'}}></i>
                                                                    </button>
                                                                </p>
                                                            </div>
                                                        </div>
                                                        <div className="col-3 text-center position-relative">
                                                            <img src={dealHost(row.image ?? labelImg)} onError={handleImgError} alt='' />
                                                        </div>
                                                    </div>
                                                </td>
                                            ))}
                                        </tr>
                                    ))}
                                    {!gridPaging.pageRows.length && <tr><td colSpan={3} className='dt-empty'>{!isSuccess ? 'Loading…' : rowData.length ? 'No matching records found' : 'No data available in table'}</td></tr>}
                                </tbody>
                            </table>
                            </PagedFrame>
                        )}
                        { !isSuccess ? <LoaderIcon /> : (rowData.length === 0 ? <h3>No products yet..</h3>: null )  }
                    </div>
                   
                    <Modal isOpen={modal} toggle={toggleModal} className="modal-md" style={{padding:0}}> 
                        <Form onSubmit={handleProductUpdate} id="updateForm">
                            <ModalHeader > Update Product </ModalHeader>
                                <ModalBody >
                                    <div className="col-md-12 d-flex justify-content-center">
                                        <div className="col-md-6">
                                            <div className="row mt-2">
                                                <div className="col-4 align-self-center">
                                                    <label htmlFor="name">Name</label>
                                                </div>
                                                <div className="col-8">
                                                    <input type="text" id="name" name="name" className="form-control" onChange={changeProductField} 
                                                    value={editingProduct.name} onClick={()=>{setFocusedField('name');setPreset(editingProduct.name)}}/>
                                                </div>
                                            </div>
                                            <div className="row mt-2">
                                                <div className="col-4 align-self-center">
                                                    <label htmlFor="price">Price</label>
                                                </div>
                                                <div className="col-8">
                                                    <input type="text" id="price" name="price" pattern="^\d+(\.\d+)?$" title="price should be in numbers" className="form-control" value={ editingProduct.price } onChange={changeProductField} 
                                                    placeholder={currency}
                                                    onClick={()=>{setFocusedField('price');setPreset(editingProduct.price)}}
                                                    />
                                                </div>
                                            </div>
                                            <div className="row mt-2">
                                                <div className="col-4 align-self-center">
                                                    <label htmlFor="barcode"> Barcode </label>
                                                </div>
                                                <div className="col-8">
                                                    <input type="text" name="code" value={editingProduct.code} 
                                                        onChange={changeProductField} 
                                                        className="form-control" 
                                                        id="barcode" 
                                                        onClick={()=>{setFocusedField('code');setPreset(editingProduct.code)}}
                                                    />
                                                </div>
                                            </div>
                                            <div className="row mt-2">
                                                <div className="col-4 align-self-center">
                                                    <label htmlFor="tax">Tax</label>
                                                </div>
                                                <div className="col-8">
                                                    <select name="tax" ref={selectRef} className="form-control select2" id="tax" onChange={changeProductField}>
                                                        <option value={''}>Choose</option>
                                                        {taxes.map( tax => <option key={tax.id} selected={(tax.amount+tax.name)?.trim()===(editingProduct.tax)?.trim()} value={tax.amount+' '+tax.name}>{tax.amount+' '+tax.name}</option>)}
                                                    </select>
                                                </div>
                                            </div>
                                            <div className="row mt-2">
                                                <div className="col-4 align-self-center">
                                                    <label htmlFor="category">Category</label>
                                                </div>
                                                <div className="col-8">
                                                    <select name="category_id" className="form-control select2" id="category" onChange={changeProductField}>
                                                        {cats.map( cat => <option key={cat.id} value={cat.id} selected={cat.name===editingProduct.catName}> {cat.name} </option>)}
                                                    </select>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="col-md-4 offset-1 align-content-center">
                                            <div className="row mt-2">
                                                <div className="form-group position-relative img">
                                                    <h5> Update Image </h5>
                                                    <label htmlFor="image">
                                                        <img 
                                                            src={ uploadedSrc ? uploadedSrc :dealHost(editingProduct.image?? labelImg)} 
                                                            alt=""
                                                            onError={handleImgError} 
                                                            style={labelStyle}  
                                                        />
                                                    </label>
                                                    <input name="image" type="file" id="image" className="d-none" onChange={handleFile} accept="image/*" />
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </ModalBody>
                            <ModalFooter>
                                <button className="btn btn-light btn-rounded" type="button" onClick={toggleModal}>
                                    Close
                                </button>
                                <button className="btn btn-success btn-rounded"> Update </button>
                            </ModalFooter> 
                        </Form>
                    </Modal>
                    {focusedField && !hasKeyboard && <TouchKeyboard
                        open
                        value={editingProduct[focusedField]}
                        onChange={onChange}
                        layout={focusedField === 'price' ? 'decimal' : 'text'}
                        label={{ name: 'Product name', price: 'Price', code: 'Barcode' }[focusedField] ?? focusedField}
                        onClose={() => setFocusedField('')}
                    />}
                </div>
            </div>
        </div>
        {focused && !hasKeyboard && <SearchBoard />}
        </>
    );
};

export default Products

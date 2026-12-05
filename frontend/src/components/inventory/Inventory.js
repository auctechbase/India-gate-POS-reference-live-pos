import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IMAGE_URL } from '../../config';
import TouchKeyboard from '../common/TouchKeyboard';
import { useSelector } from 'react-redux';
import { useGetProductsQuery, useTogglePOSMutation, useUpdateStockMutation } from '../../features/centerSlice';
import {chunk, dealHost} from '../../helpers/utils';
import labelImg from '../../asset/images/default.png';
import toast from 'react-hot-toast';
import { useSearch } from '../../contexts/SearchContext';
import SearchBoard from '../pos/SearchBoard';
import { PagedFrame, SortHeader, matchesSearch, textType, usePagedRows } from '../common/PagedTable';

// DataTables read each cell's HTML, trimmed, so a name like "1&1" was compared as "1&amp;1".
const asCellHtml = (text) => String(text ?? '').trim().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const isNumberOrEmpty = (v) => v === null || v === undefined || String(v).trim() === '' || /^-?\d+(\.\d+)?$/.test(String(v).trim());

/**
 * Sortable columns of the list, ordered the way DataTables did (its type detection on the data):
 * names as "string-utf8" when any has a non-ASCII character, prices as formatted numbers ("€ 1.95"),
 * barcodes as numbers when they all are, else as text. (Image and POS status were not usefully
 * sortable; Stock was not either, its cell held the Edit button, and now sorts by the quantity.)
 */
function listColumns(rows) {
    const names = rows.map((r) => asCellHtml(r.name));
    const codes = rows.map((r) => r.code);
    return {
        name: { value: (row) => asCellHtml(row.name), type: textType(names) },
        price: { value: (row) => row.price, type: 'number' },
        code: { value: (row) => asCellHtml(row.code), type: codes.every(isNumberOrEmpty) ? 'number' : textType(codes) },
        quantity: { value: (row) => row.quantity, type: 'number' },
    };
}
// The grid's rows are already searched and sorted (gridRows): the pager only pages them.
const NO_TEXT = () => '';
const NO_COLUMNS = {};

function Inventory() {

    const keyboardRef = useRef();

    const [ view, setView] = useState('list');
    const [ hover , setHover ]= useState(true);
    const [ preset, setPreset ] = useState(0)
    const { searchQuery, setSearchQuery, focused, setFocused } = useSearch()
    const [ stockAmount , setStockAmount ] = useState(0);

    const [position, setPosition] = useState({ x: window.screen.availWidth / 3, y: window.screen.availHeight / 2 });


    const [ rowData, setRowData] = useState([]);
    const { currency, hasKeyboard } = useSelector( state=> state.auth );
    const { data, isSuccess:gotProducts } = useGetProductsQuery();
    const [ updateStock ] = useUpdateStockMutation();
    const [ togglePOS ] = useTogglePOSMutation();

    const handleImgError = e => {
        e.target.src = labelImg
    }
    const [ hovered, setHovered ] = useState('');
    const [ stock, setStock] = useState({id:'',stock:0});
    
    useEffect(()=> {
        if(gotProducts) setRowData(data.products)
        return () => null
    },[ gotProducts, data ])

    // The search box, the top bar's search and the on-screen search keyboard (SearchBoard) all
    // share searchQuery; it is cleared when leaving the page, as before.
    const [ filter, setFilter ] = useState('');
    useEffect(()=>{
        setFilter(typeof searchQuery === 'string' ? searchQuery : '')
    },[searchQuery])
    useEffect(() => () => setSearchQuery(''), [setSearchQuery])
    const onSearch = value => { setFilter(value); setSearchQuery(value) }

    useEffect(()=>{
        keyboardRef.current?.setInput(preset)
    },[preset])

    // Only the page on screen is built (it was every product, 10-20 s per visit). Searched over
    // the name, price and barcode, like DataTables; sorted by name until a title is tapped.
    const rowText = useCallback(row => `${row.name} ${currency} ${row.price} ${row.code ?? ''}`, [currency]);
    const columns = useMemo(() => listColumns(rowData), [rowData]);
    const listPaging = usePagedRows(rowData, { search: filter, toText: rowText, columns, initialSort: { key: 'name', dir: 'asc' } });
    // The grid shows the same products (searched, by name), three to a row, 15/25/50 rows a page.
    const gridRows = useMemo(() => chunk(
        rowData
            .filter(p => matchesSearch(rowText(p), filter))
            .sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? ''), undefined, { sensitivity: 'base' }))
            .map(({id, name, image, price, quantity, pos }) => ({id, name, image:`${IMAGE_URL}/${image}`, price, quantity, pos })),
        3), [rowData, filter, rowText]);
    const gridPaging = usePagedRows(gridRows, { search: '', toText: NO_TEXT, columns: NO_COLUMNS, initialSort: null });
    const setGridPage = gridPaging.setPage;
    useEffect(() => setGridPage(0), [filter, setGridPage]);

    const handleView = view => {
        setView(view)
    }

    const handleStock = e => {
        let { id }= e.target.dataset
        setStock({id, stock: e.target.value})
    }

    const manageStock = async() => {

        if(!stock.stock) return setHover('');
        const product = rowData.find( item => item.id === parseInt(stock.id));
        try {
            await updateStock({ id: stock.id, updated: {...product, quantity: stock.stock } }).unwrap()
            setHover(true);
            setStockAmount(0);
        } catch (error) {
            toast.error("Something went wrong!");  
        }
    }

    const showInPOS = async (e) => {
        let {id, status} = e.target.dataset;
        let stat = parseInt(status) ? 0 : 1; 
        e.preventDefault();
        try {
            let res = await togglePOS({id, status:stat}).unwrap()
            if (res.status) e.target.checked = stat
        } catch (error) {
            console.log("Exception on first sight:- "+ error.message )
        }
    }

    // handling resize 
    return (
        <>
            <div className={"row w-100 h-100 mt-4"}>
                <div className="col-lg-12 grid-margin stretch-card">
                    <div className="card">
                        <form id="filter-form">
                            <div className="card-header">
                                    <div style={{display:'flex',alignItems:'end',justifyContent:'space-between'}}>
                                    <div/> 
                                    <div className="d-flex flex-end" style={{width:'140px',justifyContent:'space-around',alignItems:'center'}}>
                                        <button type="button" className={`btn btn-outline-light btn-sm`} style={{ backgroundColor:view==='grid' && '#55aaad', color: view=== 'grid' && '#fff' }} onClick={()=>handleView('grid')} > Grid </button>
                                        <button type="button" className={`btn btn-outline-light btn-sm`} style={{ backgroundColor:view==='list' && '#55aaad',color: view=== 'list' &&'#fff' }} onClick={()=>handleView('list')} > List </button>
                                    </div>
                                </div>
                            </div>
                        </form>
                        <div className="card-body" style={{ height:'200%',width:'100%' }}>
                            {view==='list' && <PagedFrame paging={listPaging} search={filter} onSearch={onSearch} onSearchClick={() => setFocused(true)}>
                            <table className='table dataTable' style={{width:'100%'}}>
                                <thead>
                                    <tr>
                                        <SortHeader label="Name" columnKey="name" paging={listPaging} />
                                        <SortHeader label="Price" columnKey="price" paging={listPaging} />
                                        <SortHeader label="Barcode" columnKey="code" paging={listPaging} />
                                        <SortHeader label="Stock" columnKey="quantity" paging={listPaging} />
                                        <th>POS status</th>
                                        <th>Image</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {listPaging.pageRows.map( row => <tr key={row.id}>
                                        <td onMouseOver={()=>setHovered('')}>{row.name}</td>
                                        <td onMouseOver={()=>setHovered('')}>{currency +' '+row.price}</td>
                                        <td onMouseOver={()=>setHovered('')}>{row.code}</td>
                                        <td className='position-relative' onMouseOver={()=>setHovered('')}>
                                            <input className='input' 
                                                data-id={row.id} 
                                                onChange={handleStock} 
                                                readOnly={hover!==row.id} 
                                                value={hover===row.id? stockAmount: row.quantity} 
                                            />
                                            <span onClick={hover!==row.id ? (e)=>{
                                                setPreset(row.quantity);
                                                setHover(row.id);
                                                setStockAmount(row.quantity)
                                                setPosition({...position, y: e.target.getBoundingClientRect().y + 50})
                                                setStock({...stock,id:row.id})
                                            }: ()=> manageStock()} className='position-absolute btn btn-sm btn-rounded btn-success' style={{right:60}}>{hover===row.id ? 'Save': 'Edit'}</span>
                                        </td>
                                        <td onMouseOver={()=>setHovered('')}>
                                            <input type='checkbox' name='status' onClick={showInPOS} data-status={row.pos} data-id={row.id} className='pos' id={`tabular-${row.id}`} defaultChecked={row.pos}/>
                                            <label htmlFor={`tabular-${row.id}`} />
                                            <div className='plate'></div>
                                        </td>
                                        <td className='position-relative img'>
                                            <img
                                                className='img-fluid img-thumbnail'
                                                src={dealHost(row.image??labelImg)}
                                                onMouseEnter={()=>setHovered(row.id)}
                                                onError={handleImgError}
                                                alt=''
                                            />
                                            {
                                                hovered === row.id && <div className='image-container' style={{backgroundImage:`url(${dealHost(row.image??labelImg)})`, backgroundSize:'cover', backgroundRepeat:'no-repeat'}}></div>
                                            }
                                        </td>
                                    </tr>)}
                                    {!listPaging.pageRows.length && <tr><td colSpan={6} className='dt-empty'>{rowData.length ? 'No matching records found' : gotProducts ? 'No data available in table' : 'Loading…'}</td></tr>}
                                </tbody>
                            </table>
                            </PagedFrame>}
                            {view === 'grid' && (
                                <PagedFrame paging={gridPaging} search={filter} onSearch={onSearch} onSearchClick={() => setFocused(true)}>
                                <table className='table grid-view dataTable' style={{width:'100%'}}>
                                    <thead>
                                        <tr className='d-none'>
                                            <th>Col</th>
                                            <th>Col</th>
                                            <th>Col</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        { gridPaging.pageRows.map( (chunk) => <tr key={chunk.map(p => p.id).join('-')}>
                                            { chunk.map( row => (<td key={row.id} colSpan={ chunk.length < 3 ? chunk.length: 0 }> <div className={`card-body d-flex grid-view`} >
                                                <div className={`col-9 d-block`}>
                                                    <div className={`row`}>
                                                        <strong className="wrapped-text">
                                                            {row.name}
                                                            {row.name.length > 40 && <span className={`tooltiptext`}>{row.name}</span>}
                                                        </strong>
                                                        <div className="row">
                                                            <b>Quantity: {row.quantity}</b>
                                                            <input className="input d-none" data-id={row.id} style={{width:80}} onClick={()=>setFocused(true)}/>
                                                        </div>
                                                        <div className="row d-flex">
                                                            <div className="align-self-center">POS</div>
                                                        </div>
                                                        <div>
                                                            <input type="checkbox" name="pos" className='pos' data-id={row.id} data-status={row.pos} onClick={showInPOS} id={`id-${row.id}`} defaultChecked={row.pos} />
                                                            <label htmlFor={`id-${row.id}`} />
                                                            <div className="plate"></div>
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="col-3 text-center">
                                                    <img src={dealHost(row.image??labelImg)} onError={handleImgError} alt=''/>
                                                </div>
                                            </div></td>)) }
                                        </tr>)}
                                        {!gridPaging.pageRows.length && <tr><td colSpan={3} className='dt-empty'>{rowData.length ? 'No matching records found' : gotProducts ? 'No data available in table' : 'Loading…'}</td></tr>}
                                    </tbody>
                                </table>
                                </PagedFrame>
                            )}
                        </div>
                    </div>
                </div>
            </div>
            {focused && !hasKeyboard && <SearchBoard />}
            {typeof hover !== 'boolean' && !hasKeyboard && <TouchKeyboard
                open
                value={stockAmount}
                onChange={v => { setStockAmount(v); setStock({...stock, stock: v}) }}
                layout="decimal"
                label="Stock"
                onClose={() => setHover(true)}
                onDone={() => manageStock()}
            />}
        </>
    )
}

export default Inventory
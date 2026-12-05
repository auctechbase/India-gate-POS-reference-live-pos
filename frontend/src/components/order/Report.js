import axios from 'axios';
import { IMAGE_URL } from '../../config';
import { useCallback, useEffect, useState } from 'react'
import { formatDatefromTimestamp } from '../../helpers/utils';
import toast from 'react-hot-toast';
import { PagedFrame, usePagedRows } from '../common/PagedTable';

// The Z reports. Before, jQuery DataTables drew them (and moved React's table around, a cause of
// "removeChild" screen crashes); now only the page on screen is built (common/PagedTable.js),
// with the same columns, 40 a page, search and no sorting, as before.
const NO_COLUMNS = {};

function Report() {
    const [reports, setReports] = useState([])
    const [search, setSearch] = useState('')

    useEffect(()=> {
        axios.get(`orders/reports`).then(({data}) => {
            setReports(data.reports)
        }).catch(()=> {})
    },[])

    const remove = ID => {
        axios.get(`orders/remove-report/${ID}`).then(({data}) => {
            if(data.status) {
                toast.success(data.message)
                setReports(list => list.filter( i => i.id!== parseInt(ID)))
            } else {
                toast.error(data.message)
            }
        }).catch(()=> toast.error("Something went wrong!"))
    }

    const rowText = useCallback(row => `${row.id}  ${formatDatefromTimestamp(row.date)}  View  Delete`, []);
    const paging = usePagedRows(reports, { search, toText: rowText, columns: NO_COLUMNS, initialSort: null, lengths: [10, 25, 40, 50, 100], initialLength: 40 });

    return (
    <div className="content-wrapper" style={{width:'100%'}}>
        <div className="row">
            <div className="col-lg-12 grid-margin stretch-card">
                <div className="card mt-5">
                    <div className="card-body">
                        <div className="table-responsive">
                            <PagedFrame paging={paging} search={search} onSearch={setSearch} idPrefix="reports">
                            <table className="table table-hover table-bordered dataTable" style={{width:'100%'}}>
                                <thead>
                                    <tr>
                                        <th>ID</th>
                                        <th>Generated On</th>
                                        <th>Action</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {paging.pageRows.map(row => (
                                        <tr key={row.id}>
                                            <td>{row.id}</td>
                                            <td>{formatDatefromTimestamp(row.date)}</td>
                                            <td>
                                                <a target="_blank" rel="noreferrer" className="btn btn-sm text-decoration-none btn-info" href={`${IMAGE_URL}/${row.path}`} download type="button">View</a>
                                                <span style={{border:'1px solid'}} className=" ms-4 btn btn-sm text-danger btn-rounded del" onClick={() => remove(row.id)}>Delete</span>
                                            </td>
                                        </tr>
                                    ))}
                                    {!paging.pageRows.length && <tr><td colSpan={3} className='dt-empty'>{reports.length ? 'No matching records found' : 'No data available in table'}</td></tr>}
                                </tbody>
                            </table>
                            </PagedFrame>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>
    )
}

export default Report

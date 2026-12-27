import assert from 'node:assert/strict';
import test from 'node:test';
import { dossierLocation, folderTrail } from '../src/modules/clientes/explorer';

const policies = [{id:'p1'}, {id:'p/2'}];
const folders = [
  {id:'f1',parentId:null,name:'Contratos'},
  {id:'f2',parentId:'f1',name:'Firmados'},
];
const open = (hash:string, edit=true) => dossierLocation(hash, policies, folders, edit);

test('el expediente abre la póliza o su calendario desde enlaces del CRM', () => {
  assert.deepEqual(open('#pagos-p1'), {page:'pagos', policyId:'p1'});
  assert.deepEqual(open('#poliza-p%2F2'), {page:'polizas', policyId:'p/2'});
  for (const page of ['contactos','tramites-cliente','ficha-cliente','seguimiento','correos','pagos','documentos','polizas','drive','nueva-poliza']) {
    assert.deepEqual(open('#'+page), {page});
  }
});

test('las rutas de otros expedientes y las acciones sin permisos vuelven al resumen', () => {
  for (const route of ['#pagos-p2','#poliza-p2','#carpeta-f3','#carpeta-%','#desconocido','']) {
    assert.deepEqual(open(route), {page:'resumen'});
  }
  for (const route of ['#tramites-cliente','#ficha-cliente','#drive','#nueva-poliza']) {
    assert.deepEqual(open(route,false), {page:'resumen'});
  }
  assert.deepEqual(open('#contactos',false), {page:'contactos'});
});

test('la ruta de documentos conserva el orden y termina incluso si hay un ciclo', () => {
  assert.deepEqual(open('#carpeta-f2', false), {page:'documentos',folderId:'f2'});
  assert.deepEqual(folderTrail(folders, 'f2'), folders);
  assert.deepEqual(folderTrail(folders, null), []);
  assert.deepEqual(folderTrail(folders, 'ajena'), []);
  const cyclic = [{...folders[0],parentId:'f2'}, folders[1]];
  assert.deepEqual(folderTrail(cyclic, 'f2'), cyclic);
});

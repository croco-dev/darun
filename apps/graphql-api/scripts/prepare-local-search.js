// Run with mongosh inside the local Search container.
const indexName = 'searchable_products_index';
const collection = db.getSiblingDB('darun').getCollection('searchableProducts');
const mappings = {
  dynamic: false,
  fields: {
    name: { type: 'string' },
    description: { type: 'string' },
    summary: { type: 'string' },
    previousNames: { type: 'string' },
    tags: { type: 'string' },
    category: { type: 'string' },
    categoryText: { type: 'string' },
  },
};

try {
  collection.getDB().createCollection(collection.getName());
} catch (error) {
  if (error.codeName !== 'NamespaceExists') throw error;
}

const [existing] = collection.getSearchIndexes(indexName);
if (!existing) {
  collection.createSearchIndex(indexName, { mappings });
} else {
  const current = existing.latestDefinition?.mappings ?? {};
  const includesEveryField =
    current.dynamic === true ||
    current.dynamic === 'true' ||
    Object.keys(mappings.fields).every(field => current.fields?.[field]);
  if (!includesEveryField) {
    // Existing local indexes keep their documents; updating the mapping rebuilds
    // the index so queries can use the fields this checkout expects.
    collection.updateSearchIndex(indexName, { mappings });
  }
}

const deadline = Date.now() + 120_000;
let indexStatus;
while (Date.now() < deadline) {
  const [index] = collection.getSearchIndexes(indexName);
  indexStatus = index?.status;
  if (indexStatus === 'FAILED') throw new Error(`${indexName} 빌드에 실패했습니다.`);
  if (indexStatus === 'READY' && index.queryable) {
    collection
      .aggregate([{ $search: { index: indexName, text: { query: 'darun', path: 'name' } } }, { $limit: 1 }])
      .toArray();
    print(`${indexName} 인덱스를 검색할 수 있습니다.`);
    quit(0);
  }
  sleep(1000);
}
throw new Error(`${indexName} 인덱스가 120초 안에 준비되지 않았습니다. 상태: ${indexStatus ?? '없음'}`);

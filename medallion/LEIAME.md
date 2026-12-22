# Processamento Medallion

Scripts `mongosh` do grupo: carga inicial dos CSV (uma única vez) e transformações periódicas (por exemplo, ao fim de cada dia), incrementais e idempotentes, a partir das coleções onde a API guarda os pedidos e as avaliações.

import type { AdminProductInput, AdminRole, ProductDto } from '@desert-web/shared';
import { Types } from 'mongoose';
import request from 'supertest';
import { AdminAccountsService } from '../src/admin-auth/admin-accounts.service';
import { clearDatabase, createSaleWindow, createTestContext, type TestContext } from './helpers';

const PASSWORD = 'teisingas-slaptazodis';

function productBody(overrides: Partial<AdminProductInput> = {}): AdminProductInput {
  return {
    name: 'Šokoladinis tortas',
    slug: 'sokoladinis-tortas',
    description: 'Su juoduoju šokoladu',
    category: 'Tortai',
    allergens: ['milk', 'eggs'],
    variants: [
      { name: '1 kg', priceCents: 2500 },
      { name: '2 kg', priceCents: 4800 },
    ],
    specialOrder: { enabled: true, minQuantity: 3 },
    isActive: true,
    ...overrides,
  };
}

/** Body for a PUT request from an existing product (with variant ids). */
function bodyFrom(p: ProductDto, overrides: Partial<AdminProductInput> = {}): AdminProductInput {
  return {
    name: p.name,
    slug: p.slug,
    description: p.description,
    category: p.category,
    allergens: p.allergens as AdminProductInput['allergens'],
    variants: p.variants.map((v) => ({ id: v.id, name: v.name, priceCents: v.priceCents })),
    specialOrder: p.specialOrder,
    isActive: p.isActive,
    ...overrides,
  };
}

describe('Admin products (/admin/products)', () => {
  let ctx: TestContext;
  let token: string;
  let ipSeq = 0;

  const http = () => request(ctx.app.getHttpServer());
  const auth = (req: request.Test) => req.set('Authorization', `Bearer ${token}`);
  const list = () => auth(http().get('/admin/products'));
  const getOne = (id: string) => auth(http().get(`/admin/products/${id}`));
  const create = (body: object) => auth(http().post('/admin/products').send(body));
  const update = (id: string, body: object) => auth(http().put(`/admin/products/${id}`).send(body));

  async function loginAs(role: AdminRole, email = `${role}@example.com`): Promise<string> {
    await ctx.app.get(AdminAccountsService).create(email, role, PASSWORD);
    ipSeq += 1;
    const res = await http()
      .post('/admin/auth/login')
      .set('X-Forwarded-For', `10.1.${Math.floor(ipSeq / 250)}.${ipSeq % 250}`)
      .send({ email, password: PASSWORD });
    expect(res.status).toBe(200);
    return res.body.token as string;
  }

  async function createOk(overrides: Partial<AdminProductInput> = {}): Promise<ProductDto> {
    const res = await create(productBody(overrides));
    expect(res.status).toBe(201);
    return res.body as ProductDto;
  }

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  afterAll(async () => {
    await ctx?.app.close();
  });

  beforeEach(async () => {
    await clearDatabase(ctx.connection);
    token = await loginAs('owner');
  });

  describe('authentication', () => {
    const id = new Types.ObjectId().toString();
    it.each([
      ['GET', '/admin/products'],
      ['GET', `/admin/products/${id}`],
      ['POST', '/admin/products'],
      ['PUT', `/admin/products/${id}`],
    ])('%s %s without a token: 401', async (method, path) => {
      const req =
        method === 'GET'
          ? http().get(path)
          : method === 'POST'
            ? http().post(path).send(productBody())
            : http().put(path).send(productBody());
      const res = await req;
      expect(res.status).toBe(401);
    });

    it('the staff role can manage products too', async () => {
      token = await loginAs('staff');
      const created = await createOk();
      expect((await list()).status).toBe(200);
      expect((await update(created.id, bodyFrom(created, { name: 'Kitas' }))).status).toBe(200);
    });
  });

  describe('POST /admin/products', () => {
    it('allergens: only EU 14 codes, without duplicates', async () => {
      const unknown = await create(
        productBody({ allergens: ['pienas'] as unknown as AdminProductInput['allergens'] }),
      );
      expect(unknown.status).toBe(400);
      expect(unknown.body.issues[0]).toMatchObject({ message: 'Pasirink alergeną iš sąrašo' });
      const duplicate = await create(productBody({ allergens: ['milk', 'milk'] }));
      expect(duplicate.status).toBe(400);
      expect(duplicate.body.issues[0]).toMatchObject({ message: 'Alergenas kartojasi' });
    });

    it('creates a product: 201 with ProductDto', async () => {
      const res = await create(productBody());

      expect(res.status).toBe(201);
      const dto = res.body as ProductDto;
      expect(dto).toMatchObject({
        name: 'Šokoladinis tortas',
        slug: 'sokoladinis-tortas',
        description: 'Su juoduoju šokoladu',
        category: 'Tortai',
        images: [],
        // Canonical ALLERGENS order.
        allergens: ['eggs', 'milk'],
        specialOrder: { enabled: true, minQuantity: 3 },
        isActive: true,
      });
      expect(dto.id).toMatch(/^[a-f\d]{24}$/);
      expect(dto.variants.map((v) => [v.name, v.priceCents])).toEqual([
        ['1 kg', 2500],
        ['2 kg', 4800],
      ]);
      expect(dto.variants.every((v) => /^[a-f\d]{24}$/.test(v.id))).toBe(true);
      expect(typeof dto.createdAt).toBe('string');

      expect((await getOne(dto.id)).body).toEqual(dto);
    });

    it('invalid data: 400 with issues', async () => {
      const res = await create({
        ...productBody(),
        name: '',
        slug: 'Ne Slug',
        variants: [{ name: '1 kg', priceCents: 12.5 }],
      });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Netinkami duomenys');
      const paths = (res.body.issues as { path: string }[]).map((i) => i.path).sort();
      expect(paths).toEqual(['name', 'slug', 'variants.0.priceCents']);
    });

    it('without variants: 400', async () => {
      const res = await create(productBody({ variants: [] }));
      expect(res.status).toBe(400);
      expect(res.body.issues).toEqual([
        { path: 'variants', message: 'Reikia bent vieno varianto' },
      ]);
    });

    it('images in the input is ignored', async () => {
      const res = await create({
        ...productBody(),
        images: [{ url: 'https://example.com/a.jpg', publicId: 'a' }],
      });
      expect(res.status).toBe(201);
      expect(res.body.images).toEqual([]);
    });

    it('duplicate slug: 409 SLUG_TAKEN', async () => {
      await createOk();
      const res = await create(productBody({ name: 'Kitas tortas' }));
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('SLUG_TAKEN');
      expect(res.body.message).toMatch(/jau naudojamas/);
    });

    it('concurrent creations with the same slug: one 201, the others 409 SLUG_TAKEN (E11000)', async () => {
      const results = await Promise.all(
        Array.from({ length: 5 }, (_, i) => create(productBody({ name: `Tortas ${i}` }))),
      );
      const statuses = results.map((r) => r.status).sort();
      expect(statuses).toEqual([201, 409, 409, 409, 409]);
      for (const r of results.filter((r) => r.status === 409)) {
        expect(r.body.code).toBe('SLUG_TAKEN');
      }
    });

    describe('without a slug: built from the name', () => {
      const withoutSlug = (overrides: Partial<AdminProductInput> = {}) => {
        const { slug: _slug, ...body } = productBody(overrides);
        return body;
      };

      it('Lithuanian name -> slug, a taken one gets the suffix -2, -3', async () => {
        const slugs: string[] = [];
        for (let i = 0; i < 3; i += 1) {
          const res = await create(withoutSlug({ name: 'Šokoladinis tortas (1 kg)' }));
          expect(res.status).toBe(201);
          slugs.push(res.body.slug as string);
        }
        expect(slugs).toEqual([
          'sokoladinis-tortas-1-kg',
          'sokoladinis-tortas-1-kg-2',
          'sokoladinis-tortas-1-kg-3',
        ]);
      });

      it('only another product slug with a similar start is taken: no suffix needed', async () => {
        await createOk({ name: 'Tortas su vyšniomis', slug: 'tortas-su-visniomis' });
        const res = await create(withoutSlug({ name: 'Tortas' }));
        expect(res.status).toBe(201);
        expect(res.body.slug).toBe('tortas');
      });

      it('a name without letters or digits: "produktas"', async () => {
        const res = await create(withoutSlug({ name: '★ ★ ★' }));
        expect(res.status).toBe(201);
        expect(res.body.slug).toBe('produktas');
      });

      it('concurrent creations with the same name: all 201, different slugs', async () => {
        const results = await Promise.all(
          Array.from({ length: 4 }, () => create(withoutSlug({ name: 'Medaus tortas' }))),
        );
        expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201]);
        expect(new Set(results.map((r) => r.body.slug)).size).toBe(4);
      });
    });

    it('variant with an id on create: 400 VARIANT_NOT_FOUND', async () => {
      const id = new Types.ObjectId().toString();
      const res = await create(productBody({ variants: [{ id, name: '1 kg', priceCents: 100 }] }));
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VARIANT_NOT_FOUND');
      expect(res.body.variantIds).toEqual([id]);
    });
  });

  describe('GET /admin/products', () => {
    it('all products, archived ones too, by name', async () => {
      await createOk({ name: 'Žemuogių pyragas', slug: 'zemuogiu-pyragas' });
      await createOk({ name: 'Šokoladinis tortas', slug: 'sokoladinis-tortas', isActive: false });
      await createOk({ name: 'Medaus tortas', slug: 'medaus-tortas' });
      await createOk({ name: 'Sūrio pyragas', slug: 'surio-pyragas' });

      const res = await list();
      expect(res.status).toBe(200);
      // Lithuanian alphabet: S < Š < Z < Ž.
      expect((res.body as ProductDto[]).map((p) => p.name)).toEqual([
        'Medaus tortas',
        'Sūrio pyragas',
        'Šokoladinis tortas',
        'Žemuogių pyragas',
      ]);
    });

    it('GET /:id: unknown or invalid id: 404', async () => {
      const missing = await getOne(new Types.ObjectId().toString());
      expect(missing.status).toBe(404);
      expect(missing.body.code).toBe('PRODUCT_NOT_FOUND');
      expect((await getOne('ne-id')).status).toBe(404);
    });
  });

  describe('PUT /admin/products/:id', () => {
    it('updates the fields, existing variants keep their _id, a new variant gets a new id', async () => {
      const created = await createOk();
      const [small, large] = created.variants;

      const res = await update(
        created.id,
        bodyFrom(created, {
          name: 'Juodojo šokolado tortas',
          slug: 'juodojo-sokolado-tortas',
          allergens: ['milk'],
          isActive: false,
          variants: [
            { id: large!.id, name: '2 kg', priceCents: 5000 },
            { id: small!.id, name: '1 kg (mažas)', priceCents: 2600 },
            { name: '3 kg', priceCents: 7000 },
          ],
        }),
      );

      expect(res.status).toBe(200);
      const dto = res.body as ProductDto;
      expect(dto).toMatchObject({
        id: created.id,
        name: 'Juodojo šokolado tortas',
        slug: 'juodojo-sokolado-tortas',
        allergens: ['milk'],
        isActive: false,
      });
      expect(dto.variants).toHaveLength(3);
      expect(dto.variants[0]).toEqual({ id: large!.id, name: '2 kg', priceCents: 5000 });
      expect(dto.variants[1]).toEqual({ id: small!.id, name: '1 kg (mažas)', priceCents: 2600 });
      expect(dto.variants[2]!.id).toMatch(/^[a-f\d]{24}$/);
      expect([small!.id, large!.id]).not.toContain(dto.variants[2]!.id);

      const stored = await ctx.productModel.findById(created.id).lean().exec();
      expect(stored!.variants.map((v) => v._id.toString())).toEqual(dto.variants.map((v) => v.id));
    });

    it('foreign variant id: 400 VARIANT_NOT_FOUND, nothing changes', async () => {
      const created = await createOk();
      const other = await createOk({ name: 'Kitas', slug: 'kitas' });
      const foreignId = other.variants[0]!.id;

      const res = await update(
        created.id,
        bodyFrom(created, {
          name: 'Pakeistas',
          variants: [{ id: foreignId, name: 'Svetimas', priceCents: 100 }],
        }),
      );

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VARIANT_NOT_FOUND');
      expect(res.body.variantIds).toEqual([foreignId]);
      expect((await getOne(created.id)).body).toEqual(created);
    });

    it('duplicate variant id: 400', async () => {
      const created = await createOk();
      const id = created.variants[0]!.id;
      const res = await update(
        created.id,
        bodyFrom(created, {
          variants: [
            { id, name: 'a', priceCents: 1 },
            { id, name: 'b', priceCents: 2 },
          ],
        }),
      );
      expect(res.status).toBe(400);
      expect(res.body.issues).toEqual([
        { path: 'variants.1.id', message: 'Tas pats variantas kartojasi' },
      ]);
    });

    it('slug taken by another product: 409 SLUG_TAKEN; keeping its own slug is allowed', async () => {
      const first = await createOk();
      const second = await createOk({ name: 'Kitas', slug: 'kitas' });

      const taken = await update(second.id, bodyFrom(second, { slug: first.slug }));
      expect(taken.status).toBe(409);
      expect(taken.body.code).toBe('SLUG_TAKEN');

      const same = await update(first.id, bodyFrom(first, { name: 'Tas pats slug' }));
      expect(same.status).toBe(200);
    });

    it('without a slug: the existing slug is not changed, even when the name changes', async () => {
      const product = await createOk();
      const { slug: _slug, ...body } = bodyFrom(product, { name: 'Visai kitas pavadinimas' });
      const res = await update(product.id, body);
      expect(res.status).toBe(200);
      expect(res.body.name).toBe('Visai kitas pavadinimas');
      expect(res.body.slug).toBe(product.slug);
    });

    it('unknown product: 404', async () => {
      const res = await update(new Types.ObjectId().toString(), productBody());
      expect(res.status).toBe(404);
      expect(res.body.code).toBe('PRODUCT_NOT_FOUND');
    });

    it('does not change the images', async () => {
      const created = await createOk();
      const image = (n: string) => ({
        _id: new Types.ObjectId(),
        publicId: `desert-web/test/products/${n}`,
        version: 1700000000,
        url: `https://res.cloudinary.com/demo/image/upload/v1700000000/desert-web/test/products/${n}.jpg`,
        width: 1200,
        height: 800,
        format: 'jpg',
        bytes: 123456,
        createdAt: new Date('2026-01-01T10:00:00.000Z'),
      });
      const images = [image('a'), image('b')];
      await ctx.productModel.updateOne({ _id: created.id }, { $set: { images } });

      const res = await update(created.id, {
        ...bodyFrom(created, { name: 'Naujas pavadinimas' }),
        images: [],
      });

      expect(res.status).toBe(200);
      expect(res.body.images).toEqual(
        images.map((i) => ({
          id: i._id.toString(),
          publicId: i.publicId,
          version: i.version,
          url: i.url,
          width: i.width,
          height: i.height,
          format: i.format,
          bytes: i.bytes,
          createdAt: i.createdAt.toISOString(),
        })),
      );
      const stored = await ctx.productModel.findById(created.id).lean().exec();
      expect(stored!.images).toEqual(images);
      expect(stored!.name).toBe('Naujas pavadinimas');
    });

    describe('removing a variant used by a sale window', () => {
      async function setup(window: {
        status: 'draft' | 'published' | 'cancelled';
        opensInMinutes: number;
        closesInMinutes: number;
      }) {
        const created = await createOk();
        const [kept, removed] = created.variants;
        const saleWindow = await createSaleWindow(ctx, {
          ...window,
          items: [
            {
              productId: new Types.ObjectId(created.id),
              variantId: new Types.ObjectId(removed!.id),
            },
          ],
        });
        const body = bodyFrom(created, {
          variants: [{ id: kept!.id, name: kept!.name, priceCents: kept!.priceCents }],
        });
        return { created, removed: removed!, saleWindow, res: await update(created.id, body) };
      }

      async function expectInUse(r: Awaited<ReturnType<typeof setup>>) {
        expect(r.res.status).toBe(409);
        expect(r.res.body).toMatchObject({
          code: 'VARIANT_IN_USE',
          variantIds: [r.removed.id],
          saleWindows: [{ id: r.saleWindow._id.toString(), title: r.saleWindow.title }],
        });
        expect(r.res.body.message).toMatch(/pašalinti negalima/);
        // Nothing changed.
        expect((await getOne(r.created.id)).body.variants).toHaveLength(2);
      }

      async function expectRemoved(r: Awaited<ReturnType<typeof setup>>) {
        expect(r.res.status).toBe(200);
        expect((r.res.body as ProductDto).variants.map((v) => v.id)).toEqual([
          r.created.variants[0]!.id,
        ]);
      }

      it('draft window (even if its time has passed): 409 VARIANT_IN_USE', async () => {
        await expectInUse(
          await setup({ status: 'draft', opensInMinutes: -120, closesInMinutes: -60 }),
        );
      });

      it('published upcoming window: 409 VARIANT_IN_USE', async () => {
        await expectInUse(
          await setup({ status: 'published', opensInMinutes: 60, closesInMinutes: 120 }),
        );
      });

      it('published currently open window: 409 VARIANT_IN_USE', async () => {
        await expectInUse(
          await setup({ status: 'published', opensInMinutes: -60, closesInMinutes: 60 }),
        );
      });

      it('finished window: the variant is removed', async () => {
        await expectRemoved(
          await setup({ status: 'published', opensInMinutes: -120, closesInMinutes: -60 }),
        );
      });

      it('cancelled upcoming window: the variant is removed', async () => {
        await expectRemoved(
          await setup({ status: 'cancelled', opensInMinutes: 60, closesInMinutes: 120 }),
        );
      });

      it('a variant used in a window can be changed (price, name), the window price does not change', async () => {
        const created = await createOk();
        const variant = created.variants[0]!;
        const saleWindow = await createSaleWindow(ctx, {
          status: 'published',
          items: [
            {
              productId: new Types.ObjectId(created.id),
              variantId: new Types.ObjectId(variant.id),
              priceCents: 2000,
            },
          ],
        });

        const res = await update(
          created.id,
          bodyFrom(created, {
            variants: created.variants.map((v) => ({ ...v, priceCents: v.priceCents + 500 })),
          }),
        );

        expect(res.status).toBe(200);
        const stored = await ctx.saleWindowModel.findById(saleWindow._id).lean().exec();
        expect(stored!.items[0]!.priceCents).toBe(2000);
      });
    });
  });

  describe('archived products on public endpoints', () => {
    it('not shown by GET /products and GET /products/:slug, but shown by GET /admin/products', async () => {
      const visible = await createOk({ name: 'Matomas', slug: 'matomas' });
      const archived = await createOk({ name: 'Archyvuotas', slug: 'archyvuotas' });
      const archive = await update(archived.id, bodyFrom(archived, { isActive: false }));
      expect(archive.status).toBe(200);

      const publicList = await http().get('/products');
      expect(publicList.status).toBe(200);
      expect((publicList.body as ProductDto[]).map((p) => p.id)).toEqual([visible.id]);

      expect((await http().get('/products/matomas')).status).toBe(200);
      expect((await http().get('/products/archyvuotas')).status).toBe(404);

      const adminList = await list();
      expect((adminList.body as ProductDto[]).map((p) => [p.name, p.isActive])).toEqual([
        ['Archyvuotas', false],
        ['Matomas', true],
      ]);
    });
  });
});

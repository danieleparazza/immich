import { Kysely } from 'kysely';
import { AccessRepository } from 'src/repositories/access.repository';
import { AssetRepository } from 'src/repositories/asset.repository';
import { DatabaseRepository } from 'src/repositories/database.repository';
import { LoggingRepository } from 'src/repositories/logging.repository';
import { PartnerRepository } from 'src/repositories/partner.repository';
import { PersonRepository } from 'src/repositories/person.repository';
import { SearchRepository } from 'src/repositories/search.repository';
import { DB } from 'src/schema';
import { SearchService } from 'src/services/search.service';
import { newMediumService } from 'test/medium.factory';
import { factory, newEmbedding } from 'test/small.factory';
import { getKyselyDB } from 'test/utils';

let defaultDatabase: Kysely<DB>;

const setup = (db?: Kysely<DB>) => {
  return newMediumService(SearchService, {
    database: db || defaultDatabase,
    real: [
      AccessRepository,
      AssetRepository,
      DatabaseRepository,
      SearchRepository,
      PartnerRepository,
      PersonRepository,
    ],
    mock: [LoggingRepository],
  });
};

beforeAll(async () => {
  defaultDatabase = await getKyselyDB();
});

describe(SearchService.name, () => {
  it('should work', () => {
    const { sut } = setup();
    expect(sut).toBeDefined();
  });

  it('should return assets', async () => {
    const { sut, ctx } = setup();
    const { user } = await ctx.newUser();

    const assets = [];
    const sizes = [12_334, 599, 123_456];

    for (let i = 0; i < sizes.length; i++) {
      const { asset } = await ctx.newAsset({ ownerId: user.id });
      await ctx.newExif({ assetId: asset.id, fileSizeInByte: sizes[i] });
      assets.push(asset);
    }

    const auth = factory.auth({ user: { id: user.id } });

    await expect(sut.searchLargeAssets(auth, {})).resolves.toEqual([
      expect.objectContaining({ id: assets[2].id }),
      expect.objectContaining({ id: assets[0].id }),
      expect.objectContaining({ id: assets[1].id }),
    ]);
  });

  describe('searchStatistics', () => {
    it('should return statistics when filtering by personIds', async () => {
      const { sut, ctx } = setup();
      const { user } = await ctx.newUser();
      const { asset } = await ctx.newAsset({ ownerId: user.id });
      const { person } = await ctx.newPerson({ ownerId: user.id });
      await ctx.newAssetFace({ assetId: asset.id, personId: person.id });

      const auth = factory.auth({ user: { id: user.id } });

      const result = await sut.searchStatistics(auth, { personIds: [person.id] });

      expect(result).toEqual({ total: 1 });
    });

    it('should return zero when no assets match the personIds filter', async () => {
      const { sut, ctx } = setup();
      const { user } = await ctx.newUser();
      const { person } = await ctx.newPerson({ ownerId: user.id });

      const auth = factory.auth({ user: { id: user.id } });

      const result = await sut.searchStatistics(auth, { personIds: [person.id] });

      expect(result).toEqual({ total: 0 });
    });
  });

  describe('searchFaces', () => {
    it('should penalize faces with large time differences when temporal penalty is enabled', async () => {
      const { sut, ctx } = setup();
      const { user } = await ctx.newUser();

      // Create assets with different timestamps
      const recentDate = new Date('2026-01-01');
      const oldDate = new Date('2022-01-01');

      const { asset: recentAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: recentDate });
      const { asset: oldAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: oldDate });

      // Create faces
      const { assetFace: recentFace } = await ctx.newAssetFace({ assetId: recentAsset.id });
      const { assetFace: oldFace } = await ctx.newAssetFace({ assetId: oldAsset.id });

      // Insert embeddings (similar embeddings)
      const embedding = newEmbedding();
      await ctx.database
        .insertInto('face_search')
        .values([
          { faceId: recentFace.id, embedding },
          { faceId: oldFace.id, embedding },
        ])
        .execute();

      // Search from recent face without temporal penalty
      const resultsWithoutPenalty = await ctx.get(SearchRepository).searchFaces({
        userIds: [user.id],
        embedding,
        numResults: 10,
        maxDistance: 5,
        queryFileCreatedAt: recentDate,
        temporalPenaltyEnabled: false,
      });

      // Search with temporal penalty
      const resultsWithPenalty = await ctx.get(SearchRepository).searchFaces({
        userIds: [user.id],
        embedding,
        numResults: 10,
        maxDistance: 5,
        queryFileCreatedAt: recentDate,
        temporalPenaltyEnabled: true,
        temporalPenaltyFactor: 0.05,
      });

      // Both should return 2 results (self + other)
      expect(resultsWithoutPenalty).toHaveLength(2);
      expect(resultsWithPenalty).toHaveLength(2);

      // The old face should have higher distance with penalty
      const oldFaceWithoutPenalty = resultsWithoutPenalty.find((r) => r.id === oldFace.id);
      const oldFaceWithPenalty = resultsWithPenalty.find((r) => r.id === oldFace.id);

      expect(oldFaceWithoutPenalty).toBeDefined();
      expect(oldFaceWithPenalty).toBeDefined();

      // With penalty, the distance should be higher for the old face
      expect(oldFaceWithPenalty!.distance).toBeGreaterThan(oldFaceWithoutPenalty!.distance);
    });
  });

  describe('withStacked option', () => {
    it('should exclude stacked assets when withStacked is false', async () => {
      const { sut, ctx } = setup();
      const { user } = await ctx.newUser();

      const { asset: primaryAsset } = await ctx.newAsset({ ownerId: user.id });
      const { asset: stackedAsset } = await ctx.newAsset({ ownerId: user.id });
      const { asset: unstackedAsset } = await ctx.newAsset({ ownerId: user.id });

      await ctx.newStack({ ownerId: user.id }, [primaryAsset.id, stackedAsset.id]);

      const auth = factory.auth({ user: { id: user.id } });

      const response = await sut.searchMetadata(auth, { withStacked: false });

      expect(response.assets.items.length).toBe(1);
      expect(response.assets.items[0].id).toBe(unstackedAsset.id);
    });

    it('should return raw embedding distance when temporal penalty is disabled', async () => {
      const { ctx } = setup();
      const { user } = await ctx.newUser();

      const recentDate = new Date('2026-01-01');
      const oldDate = new Date('2022-01-01');

      const { asset: recentAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: recentDate });
      const { asset: oldAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: oldDate });

      const { assetFace: recentFace } = await ctx.newAssetFace({ assetId: recentAsset.id });
      const { assetFace: oldFace } = await ctx.newAssetFace({ assetId: oldAsset.id });

      const embedding = newEmbedding();

      await ctx.database
        .insertInto('face_search')
        .values([
          { faceId: recentFace.id, embedding },
          { faceId: oldFace.id, embedding },
        ])
        .execute();

      const results = await ctx.get(SearchRepository).searchFaces({
        userIds: [user.id],
        embedding,
        numResults: 10,
        maxDistance: 5,
        queryFileCreatedAt: recentDate,
        temporalPenaltyEnabled: false,
        temporalPenaltyFactor: 0.05,
      });

      expect(results).toHaveLength(2);

      const selfFace = results.find((r) => r.id === recentFace.id);
      const oldFaceResult = results.find((r) => r.id === oldFace.id);

      expect(selfFace).toBeDefined();
      expect(oldFaceResult).toBeDefined();
      expect(selfFace!.distance).toBe(0);
      expect(oldFaceResult!.distance).toBe(0);
    });

    it('should not apply temporal penalty when queryFileCreatedAt is null', async () => {
      const { ctx } = setup();
      const { user } = await ctx.newUser();

      const recentDate = new Date('2026-01-01');
      const oldDate = new Date('2022-01-01');

      const { asset: recentAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: recentDate });
      const { asset: oldAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: oldDate });

      const { assetFace: recentFace } = await ctx.newAssetFace({ assetId: recentAsset.id });
      const { assetFace: oldFace } = await ctx.newAssetFace({ assetId: oldAsset.id });

      const embedding = newEmbedding();

      await ctx.database
        .insertInto('face_search')
        .values([
          { faceId: recentFace.id, embedding },
          { faceId: oldFace.id, embedding },
        ])
        .execute();

      const results = await ctx.get(SearchRepository).searchFaces({
        userIds: [user.id],
        embedding,
        numResults: 10,
        maxDistance: 5,
        queryFileCreatedAt: null,
        temporalPenaltyEnabled: true,
        temporalPenaltyFactor: 0.05,
      });

      expect(results).toHaveLength(2);

      const selfFace = results.find((r) => r.id === recentFace.id);
      const oldFaceResult = results.find((r) => r.id === oldFace.id);

      expect(selfFace).toBeDefined();
      expect(oldFaceResult).toBeDefined();
      expect(selfFace!.distance).toBe(0);
      expect(oldFaceResult!.distance).toBe(0);
    });

    it('should not apply temporal penalty when temporalPenaltyFactor is zero', async () => {
      const { ctx } = setup();
      const { user } = await ctx.newUser();

      const recentDate = new Date('2026-01-01');
      const oldDate = new Date('2022-01-01');

      const { asset: recentAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: recentDate });
      const { asset: oldAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: oldDate });

      const { assetFace: recentFace } = await ctx.newAssetFace({ assetId: recentAsset.id });
      const { assetFace: oldFace } = await ctx.newAssetFace({ assetId: oldAsset.id });

      const embedding = newEmbedding();

      await ctx.database
        .insertInto('face_search')
        .values([
          { faceId: recentFace.id, embedding },
          { faceId: oldFace.id, embedding },
        ])
        .execute();

      const results = await ctx.get(SearchRepository).searchFaces({
        userIds: [user.id],
        embedding,
        numResults: 10,
        maxDistance: 5,
        queryFileCreatedAt: recentDate,
        temporalPenaltyEnabled: true,
        temporalPenaltyFactor: 0,
      });

      expect(results).toHaveLength(2);

      const selfFace = results.find((r) => r.id === recentFace.id);
      const oldFaceResult = results.find((r) => r.id === oldFace.id);

      expect(selfFace).toBeDefined();
      expect(oldFaceResult).toBeDefined();
      expect(selfFace!.distance).toBe(0);
      expect(oldFaceResult!.distance).toBe(0);
    });

    it('should filter results using penalized distance when temporal penalty is enabled', async () => {
      const { ctx } = setup();
      const { user } = await ctx.newUser();

      const recentDate = new Date('2026-01-01');
      const oldDate = new Date('2022-01-01');

      const { asset: recentAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: recentDate });
      const { asset: oldAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: oldDate });

      const { assetFace: recentFace } = await ctx.newAssetFace({ assetId: recentAsset.id });
      const { assetFace: oldFace } = await ctx.newAssetFace({ assetId: oldAsset.id });

      const embedding = newEmbedding();

      await ctx.database
        .insertInto('face_search')
        .values([
          { faceId: recentFace.id, embedding },
          { faceId: oldFace.id, embedding },
        ])
        .execute();

      const results = await ctx.get(SearchRepository).searchFaces({
        userIds: [user.id],
        embedding,
        numResults: 10,
        maxDistance: 0.5,
        queryFileCreatedAt: recentDate,
        temporalPenaltyEnabled: true,
        temporalPenaltyFactor: 0.1,
      });

      expect(results).toHaveLength(1);
      expect(results[0].id).toBe(recentFace.id);
      expect(results[0].distance).toBe(0);
    });

    it('should order results by penalized distance and return the same distance values', async () => {
      const { ctx } = setup();
      const { user } = await ctx.newUser();

      const recentDate = new Date('2026-01-01');
      const mediumDate = new Date('2025-06-01');
      const oldDate = new Date('2022-01-01');

      const { asset: recentAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: recentDate });
      const { asset: mediumAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: mediumDate });
      const { asset: oldAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: oldDate });

      const { assetFace: recentFace } = await ctx.newAssetFace({ assetId: recentAsset.id });
      const { assetFace: mediumFace } = await ctx.newAssetFace({ assetId: mediumAsset.id });
      const { assetFace: oldFace } = await ctx.newAssetFace({ assetId: oldAsset.id });

      const embedding = newEmbedding();

      await ctx.database
        .insertInto('face_search')
        .values([
          { faceId: recentFace.id, embedding },
          { faceId: mediumFace.id, embedding },
          { faceId: oldFace.id, embedding },
        ])
        .execute();

      const results = await ctx.get(SearchRepository).searchFaces({
        userIds: [user.id],
        embedding,
        numResults: 10,
        maxDistance: 5,
        queryFileCreatedAt: recentDate,
        temporalPenaltyEnabled: true,
        temporalPenaltyFactor: 0.05,
      });

      expect(results).toHaveLength(3);

      expect(results[0].id).toBe(recentFace.id);
      expect(results[1].id).toBe(mediumFace.id);
      expect(results[2].id).toBe(oldFace.id);

      expect(results[0].distance).toBeLessThan(results[1].distance);
      expect(results[1].distance).toBeLessThan(results[2].distance);
    });

    it('should throw when numResults is invalid', async () => {
      const { ctx } = setup();
      const { user } = await ctx.newUser();

      const embedding = newEmbedding();

      expect(() =>
        ctx.get(SearchRepository).searchFaces({
          userIds: [user.id],
          embedding,
          numResults: 0,
          maxDistance: 5,
        }),
      ).toThrow("Invalid value for 'numResults': 0");
    });

    it('should not apply temporal penalty when queryFileCreatedAt is null', async () => {
      const { ctx } = setup();
      const { user } = await ctx.newUser();

      const recentDate = new Date('2026-01-01');
      const oldDate = new Date('2022-01-01');

      const { asset: recentAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: recentDate });
      const { asset: oldAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: oldDate });

      const { assetFace: recentFace } = await ctx.newAssetFace({ assetId: recentAsset.id });
      const { assetFace: oldFace } = await ctx.newAssetFace({ assetId: oldAsset.id });

      const embedding = newEmbedding();

      await ctx.database
        .insertInto('face_search')
        .values([
          { faceId: recentFace.id, embedding },
          { faceId: oldFace.id, embedding },
        ])
        .execute();

      const results = await ctx.get(SearchRepository).searchFaces({
        userIds: [user.id],
        embedding,
        numResults: 10,
        maxDistance: 5,
        queryFileCreatedAt: null,
        temporalPenaltyEnabled: true,
        temporalPenaltyFactor: 0.05,
      });

      expect(results).toHaveLength(2);

      const selfFace = results.find((r) => r.id === recentFace.id);
      const oldFaceResult = results.find((r) => r.id === oldFace.id);

      expect(selfFace).toBeDefined();
      expect(oldFaceResult).toBeDefined();
      expect(selfFace!.distance).toBe(0);
      expect(oldFaceResult!.distance).toBe(0);
    });

    it('should not apply temporal penalty when temporalPenaltyFactor is zero', async () => {
      const { ctx } = setup();
      const { user } = await ctx.newUser();

      const recentDate = new Date('2026-01-01');
      const oldDate = new Date('2022-01-01');

      const { asset: recentAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: recentDate });
      const { asset: oldAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: oldDate });

      const { assetFace: recentFace } = await ctx.newAssetFace({ assetId: recentAsset.id });
      const { assetFace: oldFace } = await ctx.newAssetFace({ assetId: oldAsset.id });

      const embedding = newEmbedding();

      await ctx.database
        .insertInto('face_search')
        .values([
          { faceId: recentFace.id, embedding },
          { faceId: oldFace.id, embedding },
        ])
        .execute();

      const results = await ctx.get(SearchRepository).searchFaces({
        userIds: [user.id],
        embedding,
        numResults: 10,
        maxDistance: 5,
        queryFileCreatedAt: recentDate,
        temporalPenaltyEnabled: true,
        temporalPenaltyFactor: 0,
      });

      expect(results).toHaveLength(2);

      const selfFace = results.find((r) => r.id === recentFace.id);
      const oldFaceResult = results.find((r) => r.id === oldFace.id);

      expect(selfFace).toBeDefined();
      expect(oldFaceResult).toBeDefined();
      expect(selfFace!.distance).toBe(0);
      expect(oldFaceResult!.distance).toBe(0);
    });

    it('should filter results using penalized distance when temporal penalty is enabled', async () => {
      const { ctx } = setup();
      const { user } = await ctx.newUser();

      const recentDate = new Date('2026-01-01');
      const oldDate = new Date('2022-01-01');

      const { asset: recentAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: recentDate });
      const { asset: oldAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: oldDate });

      const { assetFace: recentFace } = await ctx.newAssetFace({ assetId: recentAsset.id });
      const { assetFace: oldFace } = await ctx.newAssetFace({ assetId: oldAsset.id });

      const embedding = newEmbedding();

      await ctx.database
        .insertInto('face_search')
        .values([
          { faceId: recentFace.id, embedding },
          { faceId: oldFace.id, embedding },
        ])
        .execute();

      const results = await ctx.get(SearchRepository).searchFaces({
        userIds: [user.id],
        embedding,
        numResults: 10,
        maxDistance: 0.5,
        queryFileCreatedAt: recentDate,
        temporalPenaltyEnabled: true,
        temporalPenaltyFactor: 0.1,
      });

      expect(results).toHaveLength(1);
      expect(results[0].id).toBe(recentFace.id);
      expect(results[0].distance).toBe(0);
    });

    it('should include results whose penalized distance is exactly equal to maxDistance', async () => {
      const { ctx } = setup();
      const { user } = await ctx.newUser();

      const recentDate = new Date('2026-01-01');
      const oldDate = new Date('2022-01-01');

      const { asset: recentAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: recentDate });
      const { asset: oldAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: oldDate });

      const { assetFace: recentFace } = await ctx.newAssetFace({ assetId: recentAsset.id });
      const { assetFace: oldFace } = await ctx.newAssetFace({ assetId: oldAsset.id });

      const embedding = newEmbedding();

      await ctx.database
        .insertInto('face_search')
        .values([
          { faceId: recentFace.id, embedding },
          { faceId: oldFace.id, embedding },
        ])
        .execute();

      const allResults = await ctx.get(SearchRepository).searchFaces({
        userIds: [user.id],
        embedding,
        numResults: 10,
        maxDistance: 5,
        queryFileCreatedAt: recentDate,
        temporalPenaltyEnabled: true,
        temporalPenaltyFactor: 0.05,
      });

      const oldFaceResult = allResults.find((r) => r.id === oldFace.id);
      expect(oldFaceResult).toBeDefined();

      const boundaryResults = await ctx.get(SearchRepository).searchFaces({
        userIds: [user.id],
        embedding,
        numResults: 10,
        maxDistance: oldFaceResult!.distance,
        queryFileCreatedAt: recentDate,
        temporalPenaltyEnabled: true,
        temporalPenaltyFactor: 0.05,
      });

      expect(boundaryResults.map((r) => r.id)).toContain(recentFace.id);
      expect(boundaryResults.map((r) => r.id)).toContain(oldFace.id);
    });

    it('should order results by penalized distance and return the same distance values', async () => {
      const { ctx } = setup();
      const { user } = await ctx.newUser();

      const recentDate = new Date('2026-01-01');
      const mediumDate = new Date('2025-06-01');
      const oldDate = new Date('2022-01-01');

      const { asset: recentAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: recentDate });
      const { asset: mediumAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: mediumDate });
      const { asset: oldAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: oldDate });

      const { assetFace: recentFace } = await ctx.newAssetFace({ assetId: recentAsset.id });
      const { assetFace: mediumFace } = await ctx.newAssetFace({ assetId: mediumAsset.id });
      const { assetFace: oldFace } = await ctx.newAssetFace({ assetId: oldAsset.id });

      const embedding = newEmbedding();

      await ctx.database
        .insertInto('face_search')
        .values([
          { faceId: recentFace.id, embedding },
          { faceId: mediumFace.id, embedding },
          { faceId: oldFace.id, embedding },
        ])
        .execute();

      const results = await ctx.get(SearchRepository).searchFaces({
        userIds: [user.id],
        embedding,
        numResults: 10,
        maxDistance: 5,
        queryFileCreatedAt: recentDate,
        temporalPenaltyEnabled: true,
        temporalPenaltyFactor: 0.05,
      });

      expect(results).toHaveLength(3);

      expect(results[0].id).toBe(recentFace.id);
      expect(results[1].id).toBe(mediumFace.id);
      expect(results[2].id).toBe(oldFace.id);

      expect(results[0].distance).toBeLessThan(results[1].distance);
      expect(results[1].distance).toBeLessThan(results[2].distance);
    });

    it('should throw when numResults is invalid', async () => {
      const { ctx } = setup();
      const { user } = await ctx.newUser();

      const embedding = newEmbedding();

      expect(() =>
        ctx.get(SearchRepository).searchFaces({
          userIds: [user.id],
          embedding,
          numResults: 0,
          maxDistance: 5,
        }),
      ).toThrow("Invalid value for 'numResults': 0");
    });

    it('should include results whose penalized distance is exactly equal to maxDistance', async () => {
      const { ctx } = setup();
      const { user } = await ctx.newUser();

      const recentDate = new Date('2026-01-01');
      const oldDate = new Date('2022-01-01');

      const { asset: recentAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: recentDate });
      const { asset: oldAsset } = await ctx.newAsset({ ownerId: user.id, fileCreatedAt: oldDate });

      const { assetFace: recentFace } = await ctx.newAssetFace({ assetId: recentAsset.id });
      const { assetFace: oldFace } = await ctx.newAssetFace({ assetId: oldAsset.id });

      const embedding = newEmbedding();

      await ctx.database
        .insertInto('face_search')
        .values([
          { faceId: recentFace.id, embedding },
          { faceId: oldFace.id, embedding },
        ])
        .execute();

      const allResults = await ctx.get(SearchRepository).searchFaces({
        userIds: [user.id],
        embedding,
        numResults: 10,
        maxDistance: 5,
        queryFileCreatedAt: recentDate,
        temporalPenaltyEnabled: true,
        temporalPenaltyFactor: 0.05,
      });

      const oldFaceResult = allResults.find((r) => r.id === oldFace.id);
      expect(oldFaceResult).toBeDefined();

      const boundaryResults = await ctx.get(SearchRepository).searchFaces({
        userIds: [user.id],
        embedding,
        numResults: 10,
        maxDistance: oldFaceResult!.distance,
        queryFileCreatedAt: recentDate,
        temporalPenaltyEnabled: true,
        temporalPenaltyFactor: 0.05,
      });

      expect(boundaryResults.map((r) => r.id)).toContain(recentFace.id);
      expect(boundaryResults.map((r) => r.id)).toContain(oldFace.id);
    });
  });
});
